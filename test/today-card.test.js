const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

function appWindow() {
  let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  dom.window.V2 = require('../lib/v2-logic.js');
  return dom.window;
}

test('year sales total skips cancelled and other statuses and formats whole dollars', () => {
  const window = appWindow();
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="dashYearSales"/);
  const total = window.yearSalesTotal([
    { status: 'sold', is_cancelled: false, sale_amount: 1000 },
    { status: 'sold', is_cancelled: null, sale_amount: 2000.4 },
    { status: 'sold', is_cancelled: true, sale_amount: 5000 },
    { status: 'not_sold', sale_amount: 9000 }
  ]);
  assert.equal(total, 3000.4);
  assert.equal(window.yearSalesLabel(2026, 123456), '2026 Sales: $123,456');
  assert.equal(window.yearSalesLabel(2026, total), '2026 Sales: $3,000');
});

test('a missing lat/lng is geocoded and the save finishes before the card continues', async () => {
  const window = appWindow();
  const updates = [];
  window.sb = {
    from() {
      return {
        update(row) {
          updates.push(row);
          return { eq: () => Promise.resolve({ error: null }) };
        }
      };
    }
  };
  window.mileageGeocode = async (address) => {
    assert.equal(address, '34 Saratoga Dr');
    return { lat: 40.3, lng: -74.58 };
  };
  const lead = { id: 'lead-1', customer_address: '34 Saratoga Dr', lat: null, lng: null };
  const coords = await window.ensureLeadCoords(lead);
  assert.deepEqual(coords, { lat: 40.3, lng: -74.58 });
  assert.equal(lead.lat, 40.3);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].lng, -74.58);
  const present = await window.ensureLeadCoords(lead);
  assert.equal(present.lat, 40.3);
  assert.equal(updates.length, 1);
});

test('failed weather lookups retry after about a minute and show the reason', async () => {
  const window = appWindow();
  const lead = { id: 'a', appointment_at: new Date().toISOString(), customer_name: 'Rita', customer_address: '1 Main', status: 'pending', lat: 40.3, lng: -74.58 };
  const failed = {
    at: Date.now() - 70 * 1000,
    originKey: 'home',
    data: { weather: null, drive: null, degraded: 'unavailable', error: 'HTTP 503' }
  };
  assert.equal(window.cacheFresh(failed, lead, 'home'), false);
  const recent = { at: Date.now(), originKey: 'home', data: failed.data };
  assert.equal(window.cacheFresh(recent, lead, 'home'), true);
  const ok = {
    at: Date.now() - 5 * 60 * 1000,
    originKey: 'home',
    data: { weather: { summary: '48°F' }, drive: { miles: 12.2, minutes: 18 } }
  };
  assert.equal(window.cacheFresh(ok, lead, 'home'), true);
  window.sb = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'token', expires_at: Math.floor(Date.now() / 1000) + 3600 } } })
    }
  };
  window.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ weather: null, drive: null, degraded: 'unavailable', error: 'HTTP 503' })
  });
  await window.fetchConditionsFor(lead, [lead], { access_token: 'token' }, { lat: 40.1, lng: -74.6 });
  const html = window.todayRowHtml(lead, 0, lead, {});
  assert.match(html, /HTTP 503/);
  assert.match(html, /Tap to retry/);
  assert.equal(html.includes('Weather unavailable'), false);
  assert.equal(html.includes('Drive from home'), false);
});

test('a 401 refreshes the session and retries the lookup once', async () => {
  const window = appWindow();
  const seen = [];
  window.sb = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'old-token', expires_at: Math.floor(Date.now() / 1000) + 3600 } } }),
      refreshSession: async () => ({ data: { session: { access_token: 'new-token', expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null })
    }
  };
  window.fetch = async (url, opts) => {
    const auth = opts && opts.headers && opts.headers.Authorization;
    seen.push(auth);
    if (String(auth).includes('old-token')) {
      return { ok: false, status: 401, json: async () => ({ error: 'Sign in required' }) };
    }
    return { ok: true, status: 200, json: async () => ({ lat: 40.2, lng: -74.7, matched: '1 Main' }) };
  };
  const body = await window.mileageFetchJson('/api/geocode?address=1%20Main', 1000);
  assert.equal(body.lat, 40.2);
  assert.equal(seen.length, 2);
  assert.match(seen[1], /new-token/);
});
