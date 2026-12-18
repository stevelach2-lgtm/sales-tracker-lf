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

function parse(html) {
  return new JSDOM('<body>' + html + '</body>').window.document;
}

function makeSb(appointments) {
  function from(table) {
    const chain = new Proxy({}, {
      get(_target, prop) {
        if (prop === 'then') {
          return (resolve, reject) => {
            const data = table === 'leads' ? appointments.slice() : [];
            return Promise.resolve({ data: data, error: null }).then(resolve, reject);
          };
        }
        return () => chain;
      }
    });
    return chain;
  }
  return {
    from,
    auth: { getSession: async () => ({ data: { session: null }, error: null }) }
  };
}

test('zillowHref builds a Zillow homes URL from the address and skips a blank one', () => {
  const window = appWindow();
  assert.equal(
    window.zillowHref('12 Oak Street, Doylestown, PA'),
    'https://www.zillow.com/homes/12-Oak-Street-Doylestown-PA_rb/'
  );
  assert.equal(
    window.zillowHref('18 Elm St, Medford, NJ 08055'),
    'https://www.zillow.com/homes/18-Elm-St-Medford-NJ-08055_rb/'
  );
  assert.equal(
    window.zillowHref("123 Main St #4, O'Brien & Sons, NJ"),
    'https://www.zillow.com/homes/123-Main-St-4-OBrien-and-Sons-NJ_rb/'
  );
  assert.equal(window.zillowHref(''), '');
  assert.equal(window.zillowHref('   '), '');
  assert.equal(window.zillowHref(null), '');
});

test('zillow link opens in a new tab and does not follow the card tap', () => {
  const window = appWindow();
  const html = window.zillowLink('"><img src=x onerror=alert(1)>');
  assert.equal(html.includes('<img'), false);
  const doc = parse(
    '<div id="card">' + html + '</div>'
  );
  const link = doc.querySelector('a.zillow-link');
  assert.ok(link);
  assert.equal(link.textContent, 'Zillow');
  assert.equal(link.getAttribute('target'), '_blank');
  assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
  assert.match(link.getAttribute('onclick') || '', /stopPropagation/);
  assert.match(link.getAttribute('href'), /^https:\/\/www\.zillow\.com\/homes\/[A-Za-z0-9%._~-]+_rb\/$/);
  assert.equal(String(link.getAttribute('href')).includes('"'), false);
  assert.equal(String(link.getAttribute('href')).includes('<'), false);

  const live = appWindow();
  let taps = 0;
  live.document.body.innerHTML = '<div id="card">' + live.zillowLink('12 Oak Street, Doylestown, PA') + '</div>';
  const card = live.document.getElementById('card');
  card.addEventListener('click', () => { taps += 1; });
  const anchor = card.querySelector('a.zillow-link');
  anchor.dispatchEvent(new live.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(taps, 0);
});

test('today lead card shows Zillow next to the address and hides it when the address is blank', () => {
  const window = appWindow();
  const lead = {
    id: 'lead-1',
    customer_name: 'Joan Connor',
    customer_address: '12 Oak Street, Doylestown, PA',
    appointment_at: new Date().toISOString(),
    status: 'pending',
    product: 'leaffilter'
  };
  const row = parse(window.todayRowHtml(lead, 0, null, {}));
  const addr = row.querySelector('.today-addr');
  assert.ok(addr);
  const maps = addr.querySelector('a.maps-link');
  const zillow = addr.querySelector('a.zillow-link');
  assert.ok(maps);
  assert.equal(maps.textContent, '12 Oak Street, Doylestown, PA');
  assert.equal(zillow.textContent, 'Zillow');
  assert.equal(zillow.getAttribute('href'), 'https://www.zillow.com/homes/12-Oak-Street-Doylestown-PA_rb/');
  assert.equal(zillow.getAttribute('target'), '_blank');
  assert.equal(zillow.getAttribute('rel'), 'noopener noreferrer');
  assert.match(zillow.getAttribute('onclick') || '', /stopPropagation/);
  assert.ok(addr.innerHTML.indexOf('maps-link') < addr.innerHTML.indexOf('zillow-link'));

  const card = parse(window.todayCardHtml([lead], {}));
  assert.equal(
    card.querySelector('#todayCard a.zillow-link').getAttribute('href'),
    'https://www.zillow.com/homes/12-Oak-Street-Doylestown-PA_rb/'
  );

  const blank = parse(window.todayRowHtml({ ...lead, id: 'lead-2', customer_address: '   ' }, 0, null, {}));
  assert.equal(blank.querySelector('a.zillow-link'), null);
  assert.equal(blank.querySelector('a.maps-link'), null);
  const missing = parse(window.todayRowHtml({ ...lead, id: 'lead-3', customer_address: '' }, 0, null, {}));
  assert.equal(missing.querySelector('a.zillow-link'), null);
});

test('dashboard upcoming card shows Zillow beside the address and skips a blank address', async () => {
  const window = appWindow();
  const today = window.todayEtKey();
  const appointments = [
    {
      id: 'joan',
      status: 'pending',
      customer_name: 'Joan Connor',
      customer_phone: '(215) 362-4042',
      customer_address: '12 Oak Street, Doylestown, PA',
      appointment_at: window.etLocalInputToIso(today + 'T11:00'),
      product: 'leaffilter',
      is_cancelled: false
    },
    {
      id: 'blank',
      status: 'pending',
      customer_name: 'No Address',
      customer_phone: '',
      customer_address: '   ',
      appointment_at: window.etLocalInputToIso(today + 'T12:00'),
      product: 'leaffilter',
      is_cancelled: false
    }
  ];
  window.sb = makeSb(appointments);
  window._v2Preview = true;
  await window.loadAppointments();
  const card = window.document.getElementById('dashApptCard');
  const links = [...card.querySelectorAll('a.zillow-link')];
  assert.equal(links.length, 1);
  assert.equal(links[0].textContent, 'Zillow');
  assert.equal(links[0].getAttribute('href'), 'https://www.zillow.com/homes/12-Oak-Street-Doylestown-PA_rb/');
  assert.equal(links[0].getAttribute('target'), '_blank');
  assert.equal(links[0].getAttribute('rel'), 'noopener noreferrer');
  assert.match(links[0].getAttribute('onclick') || '', /stopPropagation/);
  const joanAddr = links[0].closest('div');
  assert.ok(joanAddr.querySelector('a.maps-link'));
  assert.match(joanAddr.querySelector('a.maps-link').textContent, /12 Oak Street, Doylestown, PA/);

  const todayCard = window.document.getElementById('todayCard');
  const todayLinks = [...todayCard.querySelectorAll('a.zillow-link')];
  assert.equal(todayLinks.length, 1);
  assert.equal(todayLinks[0].getAttribute('href'), 'https://www.zillow.com/homes/12-Oak-Street-Doylestown-PA_rb/');
});
