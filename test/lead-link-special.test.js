const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM, ResourceLoader } = require('jsdom');

const htmlPath = path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
html = html.replace(/boot\(\);\s*<\/script>/, '</script>');

const SPECIAL_TEMPLATE = "Hi [Name], it's [RepName] with [Product]. We've got a special going on right now that could get you a lower price than what we went over. If you're interested, just reply here or give me a call.";
const SPECIAL_LINDA_LF = "Hi Linda, it's Steve with LeafFilter. We've got a special going on right now that could get you a lower price than what we went over. If you're interested, just reply here or give me a call.";
const SPECIAL_LINDA_LTG = "Hi Linda, it's Steve with permanent lighting. We've got a special going on right now that could get you a lower price than what we went over. If you're interested, just reply here or give me a call.";
const SPECIAL_LINDA_GENERIC = "Hi Linda, it's Steve with our product. We've got a special going on right now that could get you a lower price than what we went over. If you're interested, just reply here or give me a call.";

function loadWindow(url, userAgent) {
  const dom = new JSDOM(html, {
    url: url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    resources: new ResourceLoader({ userAgent: userAgent })
  });
  return dom.window;
}

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function leadRow(extra) {
  return Object.assign({
    id: 'lead-1',
    status: 'not_sold',
    product: 'leaffilter',
    customer_name: 'Linda Coleman',
    customer_phone: '555-123-4567',
    customer_address: '10 Main St, Medford, NJ',
    followup_name: '',
    followup_phone: '',
    sale_amount: 4500,
    retail_price: 8000,
    footage: 120,
    quote_items: [],
    notes: '',
    reason_id: null,
    sales_date: '2026-10-01',
    lead_type: 'company',
    not_sold_reasons: { label: 'Price' },
    followup_stopped_reason: null,
    followup_done: false,
    followup_date: null,
    is_cancelled: false,
    is_btd: false,
    commission_paid: false
  }, extra || {});
}

function makeSb(state) {
  state.updates = [];
  function from(table) {
    const query = { table, action: 'select', filters: [], payload: null, single: false };
    function finish() {
      if (query.action === 'update') {
        state.updates.push({ table, payload: query.payload, filters: query.filters.slice() });
        const payload = query.payload || {};
        if (state.missingColumn && Object.prototype.hasOwnProperty.call(payload, state.missingColumn)) {
          return Promise.resolve({
            data: null,
            error: { message: "Could not find the '" + state.missingColumn + "' column of 'leads' in the schema cache" }
          });
        }
        const idEq = query.filters.find(f => f[0] === 'eq' && f[1] === 'id');
        const id = idEq ? idEq[2] : '';
        if (state.leads && state.leads[id] && payload) Object.assign(state.leads[id], payload);
        return Promise.resolve({ data: null, error: null });
      }
      if (query.action === 'upsert' || query.action === 'insert' || query.action === 'delete') {
        return Promise.resolve({ data: null, error: null });
      }
      if (query.single) {
        if (table === 'leads') {
          const idEq = query.filters.find(f => f[0] === 'eq' && f[1] === 'id');
          const id = idEq ? idEq[2] : '';
          const row = state.leads[id];
          if (!row) return Promise.resolve({ data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } });
          return Promise.resolve({ data: row, error: null });
        }
        if (table === 'profiles') {
          return Promise.resolve({ data: { first_name: 'Steve', last_name: 'Smith', full_name: 'Steve Smith', phone: '', office: '' }, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      }
      return Promise.resolve({ data: [], error: null });
    }
    const chain = new Proxy({}, {
      get(_target, prop) {
        if (typeof prop !== 'string') return undefined;
        if (prop === 'then') return (resolve, reject) => finish().then(resolve, reject);
        if (prop === 'single' || prop === 'maybeSingle') return () => { query.single = true; return finish(); };
        if (prop === 'insert') return () => { query.action = 'insert'; return chain; };
        if (prop === 'upsert') return () => { query.action = 'upsert'; return chain; };
        if (prop === 'update') return (payload) => { query.action = 'update'; query.payload = payload; return chain; };
        if (prop === 'delete') return () => { query.action = 'delete'; return chain; };
        if (prop === 'eq') return (col, val) => { query.filters.push(['eq', col, val]); return chain; };
        return () => chain;
      }
    });
    return chain;
  }
  return {
    from,
    auth: {
      getSession: async () => ({ data: { session: state.session }, error: null }),
      getUser: async () => ({ data: { user: state.session ? state.session.user : null }, error: null })
    }
  };
}

function installAuth(window, state) {
  window.sb = makeSb(state);
  window.localStorage.setItem('lf_user_id', state.session ? state.session.user.id : '');
}

const session = { user: { id: 'user-1', email: 'steve@example.com' }, access_token: 'token' };

function settle() {
  return new Promise(resolve => setTimeout(resolve, 30));
}

test('the page still parses and the dashboard shell is present', () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/', DESKTOP_UA);
  assert.equal(window.document.title, 'LeafFilter Sales Tracker');
  assert.ok(window.document.getElementById('app'));
  assert.equal(typeof window.boot, 'function');
  assert.equal(typeof window.openLeadEdit, 'function');
  assert.equal(typeof window.buildSmsHref, 'function');
  window.close();
});

test('special offer template is editable and fills first name, rep, and product', async () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/', IPHONE_UA);
  const defaults = window.defaultFuTemplates();
  assert.equal(defaults.special.offer, SPECIAL_TEMPLATE);
  assert.equal(window.specialOfferMessage('Linda Coleman', 'leaffilter', 'Steve'), SPECIAL_LINDA_LF);
  assert.equal(window.specialOfferMessage('Dr. Linda Coleman', 'roofline', 'Steve'), SPECIAL_LINDA_LTG);
  assert.equal(window.specialOfferMessage('Linda Coleman', 'lighting', 'Steve'), SPECIAL_LINDA_LTG);
  assert.equal(window.specialOfferMessage('Linda Coleman', null, 'Steve'), SPECIAL_LINDA_GENERIC);
  assert.equal(window.specialOfferMessage('Linda Coleman', '', 'Steve'), SPECIAL_LINDA_GENERIC);
  assert.equal(window.specialOfferMessage('Linda Coleman', 'leaffilter', 'Steve').includes('Coleman'), false);
  assert.equal(window.specialOfferMessage('Linda Coleman', 'leaffilter', 'Your Rep'), SPECIAL_LINDA_LF.replace('Steve', 'your rep'));
  const merged = window.mergeFuTemplates(defaults, { special: { offer: 'Special for [Name] from [RepName] about [Product].' } });
  assert.equal(merged.special.offer, 'Special for [Name] from [RepName] about [Product].');
  assert.equal(merged.price.leaffilter.day2, defaults.price.leaffilter.day2);
  const untouched = window.mergeFuTemplates(defaults, { price: { leaffilter: { day2: 'Custom day 2' } } });
  assert.equal(untouched.special.offer, SPECIAL_TEMPLATE);
  window.renderFuTemplateEditor();
  const field = window.document.getElementById('fuSpecialOfferTemplate');
  assert.ok(field);
  assert.equal(field.value, SPECIAL_TEMPLATE);
  field.value = 'Special for [Name] from [RepName] about [Product].';
  field.dispatchEvent(new window.Event('input'));
  await window.saveFuTemplates();
  assert.equal(window.specialOfferMessage('Linda Coleman', 'leaffilter', 'Steve'), 'Special for Linda from Steve about LeafFilter.');
  window.close();
});

test('sms links use &body= on iPhone and ?body= elsewhere', () => {
  const iphone = loadWindow('https://sales-tracker-lf.vercel.app/', IPHONE_UA);
  const desktop = loadWindow('https://sales-tracker-lf.vercel.app/', DESKTOP_UA);
  const msg = SPECIAL_LINDA_LF;
  const apple = iphone.buildSmsHref('555-123-4567', msg);
  const other = desktop.buildSmsHref('(555) 123-4567', msg);
  assert.equal(apple, 'sms:+15551234567&body=' + encodeURIComponent(msg));
  assert.equal(other, 'sms:+15551234567?body=' + encodeURIComponent(msg));
  assert.equal(apple.includes('?body='), false);
  assert.equal(other.startsWith('sms:+15551234567?body='), true);
  iphone.close();
  desktop.close();
});

test('a not-sold lead with a phone shows Text special offer and builds the sms link', async () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/?lead=lead-1', IPHONE_UA);
  const document = window.document;
  const opened = [];
  window.openSmsComposer = (phone, msg) => { opened.push({ phone, msg, href: window.buildSmsHref(phone, msg) }); };
  window.sb = makeSb({ session: session, leads: { 'lead-1': leadRow() } });
  await window.openLeadEdit('lead-1');
  const btn = document.getElementById('esSpecialOfferBtn');
  assert.ok(btn);
  assert.equal(btn.style.display, 'block');
  assert.equal(btn.textContent.trim(), 'Text special offer');
  await window.loadRepProfile();
  await window.textSpecialOffer();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].phone, '555-123-4567');
  assert.equal(opened[0].msg, SPECIAL_LINDA_LF);
  assert.equal(opened[0].href, 'sms:+15551234567&body=' + encodeURIComponent(SPECIAL_LINDA_LF));
  window.close();
});

test('the special offer button stays hidden without a phone or when the lead is not a no-sale', async () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/', IPHONE_UA);
  const document = window.document;
  window.sb = makeSb({
    session: null,
    leads: {
      blank: leadRow({ id: 'blank', customer_phone: '', followup_phone: '' }),
      short: leadRow({ id: 'short', customer_phone: '555-123' }),
      follow: leadRow({ id: 'follow', customer_phone: '', followup_phone: '(215) 362-4042', product: null }),
      sold: leadRow({ id: 'sold', status: 'sold', customer_phone: '555-123-4567' })
    }
  });
  await window.openLeadEdit('blank');
  assert.equal(document.getElementById('esSpecialOfferBtn').style.display, 'none');
  await window.openLeadEdit('short');
  assert.equal(document.getElementById('esSpecialOfferBtn').style.display, 'none');
  await window.openLeadEdit('sold');
  assert.equal(document.getElementById('esSpecialOfferBtn').style.display, 'none');
  await window.openLeadEdit('follow');
  assert.equal(document.getElementById('esSpecialOfferBtn').style.display, 'block');
  document.getElementById('esNsFuPhone').value = '';
  window.refreshSpecialOfferBtn();
  assert.equal(document.getElementById('esSpecialOfferBtn').style.display, 'none');
  window.close();
});

test('a logged-out deep link keeps ?lead= through sign-in, then opens the lead and clears it', async () => {
  const window = loadWindow('https://project-5188q.vercel.app/?foo=1&lead=lead-1#access_token=kept', DESKTOP_UA);
  const document = window.document;
  const state = { session: null, leads: { 'lead-1': leadRow() } };
  installAuth(window, state);
  await window.boot();
  assert.equal(window.location.search, '?foo=1&lead=lead-1');
  assert.equal(window.location.hash, '#access_token=kept');
  assert.equal(document.getElementById('editOverlay').classList.contains('open'), false);
  assert.equal(document.getElementById('cfg').classList.contains('open'), true);
  assert.equal(document.getElementById('app').style.display, 'none');

  window.history.replaceState(null, '', '/?foo=1&lead=lead-1');
  state.session = session;
  await window.boot();
  assert.equal(document.getElementById('editOverlay').classList.contains('open'), true);
  assert.equal(document.getElementById('esNsFuName').value, 'Linda Coleman');
  assert.equal(window.location.search.includes('lead='), false);
  assert.equal(window.location.search, '?foo=1');
  assert.equal(document.getElementById('app').style.display, 'block');
  await settle();
  window.close();
});

test('a signed-in deep link still opens when the hash is already carrying a token', async () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/?lead=lead-1#access_token=tok', DESKTOP_UA);
  const document = window.document;
  installAuth(window, { session: session, leads: { 'lead-1': leadRow({ customer_name: 'Pat Smith' }) } });
  await window.boot();
  assert.equal(document.getElementById('editOverlay').classList.contains('open'), true);
  assert.equal(document.getElementById('esNsFuName').value, 'Pat Smith');
  assert.equal(window.location.search.includes('lead='), false);
  await settle();
  window.close();
});

test('an unknown lead id toasts, stays on the dashboard, and drops the param', async () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/?lead=missing', DESKTOP_UA);
  const document = window.document;
  const toasts = [];
  window.toast = (msg, type) => { toasts.push({ msg, type }); };
  installAuth(window, { session: session, leads: {} });
  await window.boot();
  assert.equal(document.getElementById('editOverlay').classList.contains('open'), false);
  assert.equal(document.getElementById('app').style.display, 'block');
  assert.equal(window.location.search, '');
  assert.equal(window.location.pathname, '/');
  assert.ok(toasts.some(t => t.type === 'err' && /could not load lead/i.test(t.msg)));
  await settle();
  window.close();
});

test('tapping Text special offer stamps the lead and switches the button to Text again', async () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/', IPHONE_UA);
  const document = window.document;
  const opened = [];
  window.openSmsComposer = (phone, msg) => { opened.push({ phone, msg }); };
  const state = { session: session, leads: { 'lead-1': leadRow() } };
  window.sb = makeSb(state);
  await window.openLeadEdit('lead-1');
  await window.loadRepProfile();
  const before = Date.parse('2026-12-09T19:22:00.000Z');
  const realNow = Date.now;
  Date.now = () => before;
  const RealDate = window.Date;
  function FixedDate(...args) {
    if (args.length === 0) return new RealDate(before);
    return new RealDate(...args);
  }
  FixedDate.now = () => before;
  FixedDate.UTC = RealDate.UTC;
  FixedDate.parse = RealDate.parse;
  FixedDate.prototype = RealDate.prototype;
  window.Date = FixedDate;
  try {
    await window.textSpecialOffer();
  } finally {
    window.Date = RealDate;
    Date.now = realNow;
  }
  assert.equal(opened.length, 1);
  const writes = state.updates.filter(u => u.payload && Object.prototype.hasOwnProperty.call(u.payload, 'special_offer_texted_at'));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].payload.special_offer_texted_at, '2026-12-09T19:22:00.000Z');
  assert.deepEqual(writes[0].filters, [['eq', 'id', 'lead-1']]);
  assert.equal(document.getElementById('esSpecialOfferBtn').textContent.trim(), 'Text again');
  assert.equal(document.getElementById('esSpecialOfferNote').textContent, 'Special offer texted Dec 9, 2:22 PM');
  assert.equal(document.getElementById('esSpecialOfferUndo').style.display, 'block');
  assert.equal(document.getElementById('esSpecialOfferUndo').textContent.trim(), 'Undo / clear');

  await window.clearSpecialOfferTexted();
  const cleared = state.updates.filter(u => u.payload && Object.prototype.hasOwnProperty.call(u.payload, 'special_offer_texted_at'));
  assert.equal(cleared[cleared.length - 1].payload.special_offer_texted_at, null);
  assert.equal(document.getElementById('esSpecialOfferBtn').textContent.trim(), 'Text special offer');
  assert.equal(document.getElementById('esSpecialOfferNote').style.display, 'none');
  assert.equal(document.getElementById('esSpecialOfferUndo').style.display, 'none');
  window.close();
});

test('a missing special_offer_texted_at column still opens the text and leaves the button alone', async () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/', IPHONE_UA);
  const document = window.document;
  const opened = [];
  window.openSmsComposer = (phone, msg) => { opened.push(msg); };
  const state = { session: session, missingColumn: 'special_offer_texted_at', leads: { 'lead-1': leadRow() } };
  window.sb = makeSb(state);
  await window.openLeadEdit('lead-1');
  await window.textSpecialOffer();
  assert.equal(opened.length, 1);
  assert.equal(document.getElementById('esSpecialOfferBtn').textContent.trim(), 'Text special offer');
  assert.equal(document.getElementById('esSpecialOfferNote').style.display, 'none');
  assert.ok(state.updates.some(u => u.payload && u.payload.special_offer_texted_at));
  assert.ok(state.updates.some(u => u.payload && !Object.prototype.hasOwnProperty.call(u.payload, 'special_offer_texted_at')));
  window.close();
});

test('not-sold lead lists show Texted after the special offer was tapped', () => {
  const window = loadWindow('https://sales-tracker-lf.vercel.app/', DESKTOP_UA);
  const document = window.document;
  const stamp = '2026-12-09T19:22:00.000Z';
  window.renderHist([
    leadRow({ special_offer_texted_at: stamp }),
    leadRow({ id: 'plain', customer_name: 'Pat Smith', special_offer_texted_at: null }),
    leadRow({ id: 'sold', status: 'sold', customer_name: 'Sold Sam', special_offer_texted_at: stamp })
  ]);
  const hist = document.getElementById('histList').innerHTML;
  const lindaAt = hist.indexOf("openLeadEdit('lead-1')");
  const patAt = hist.indexOf("openLeadEdit('plain')");
  const soldAt = hist.indexOf("openLeadEdit('sold')");
  assert.ok(lindaAt >= 0 && patAt > lindaAt && soldAt > patAt);
  assert.match(hist.slice(lindaAt, patAt), /Texted/);
  assert.equal(hist.slice(patAt, soldAt).includes('Texted'), false);
  assert.equal(hist.slice(soldAt).includes('Texted'), false);

  window.renderFollowUpList([
    {
      id: 'lead-1',
      name: 'Linda Coleman',
      phone: '5551234567',
      reason: 'Price',
      address: '',
      product: 'leaffilter',
      stepLabel: 'Day 1',
      specialOfferTextedAt: stamp,
      plan: { bucket: 'today', date: '2026-12-09', group: 'price', stoppedReason: '' }
    },
    {
      id: 'plain',
      name: 'Pat Smith',
      phone: '5551234568',
      reason: 'Price',
      address: '',
      product: 'leaffilter',
      stepLabel: 'Day 1',
      specialOfferTextedAt: '',
      plan: { bucket: 'today', date: '2026-12-09', group: 'price', stoppedReason: '' }
    }
  ]);
  const fu = document.getElementById('fuList').innerHTML;
  const fuLinda = fu.slice(fu.indexOf('Linda Coleman'), fu.indexOf('Pat Smith'));
  assert.match(fuLinda, /Texted/);
  assert.equal(fu.slice(fu.indexOf('Pat Smith')).includes('Texted'), false);
  window.close();
});

test('the special offer migration lets a rep stamp his own lead', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '2026-12-09_special_offer_texted_at.sql'), 'utf8');
  assert.match(sql, /add column if not exists special_offer_texted_at timestamptz/i);
  assert.match(sql, /grant select \(special_offer_texted_at\), update \(special_offer_texted_at\)\s+on table public\.leads to authenticated/i);
  assert.match(sql, /using \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(sql, /with check \(\(select auth\.uid\(\)\) = user_id\)/);
});
