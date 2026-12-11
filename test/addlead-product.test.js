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
  return dom.window;
}

function fillLead(window, product) {
  const document = window.document;
  document.getElementById('apptAddForm').style.display = 'block';
  document.getElementById('apptAddName').value = 'Rita Alvarez';
  document.getElementById('apptAddAddr').value = '18 Elm St, Medford, NJ';
  document.getElementById('apptAddWhen').value = '2026-12-12T15:00';
  document.getElementById('apptAddPhone').value = '6095550101';
  if (product) window.setApptAddProduct(product);
}

test('Add Lead asks LeafFilter or Lighting and does not pick one yet', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const dash = html.slice(html.indexOf('id="dashAddLead"'), html.indexOf('id="dashNextUp"'));
  assert.match(dash, /LeafFilter or Lighting\?/);
  assert.match(dash, /data-appt-product="leaffilter"/);
  assert.match(dash, /data-appt-product="roofline"/);
  assert.match(dash, /data-product=""/);
  assert.match(html, /id="esProdLf"/);
  assert.match(html, /id="esProdLtg"/);
  assert.match(html, /setResultProduct\('roofline'\)/);
  assert.match(html, /setResultProduct\('leaffilter'\)/);
});

test('saving a lead requires a product and stores the app values', async () => {
  const window = appWindow();
  const document = window.document;
  const saved = [];
  window.sb = {
    from() {
      return {
        insert(row) {
          saved.push(row);
          return { select() { return { single: async () => ({ data: Object.assign({ id: 'lead-1' }, row), error: null }) }; } };
        }
      };
    }
  };
  window.loadAppointments = async () => {};
  window.loadTextToday = () => {};
  const toasts = [];
  window.toast = (msg) => { toasts.push(msg); };

  fillLead(window, '');
  await window.saveNewAppointment();
  assert.equal(saved.length, 0);
  assert.equal(toasts.some(msg => /LeafFilter or Lighting/.test(msg)), true);

  window.setApptAddProduct('roofline');
  await window.saveNewAppointment();
  assert.equal(saved[0].product, 'roofline');
  assert.equal(saved[0].customer_name, 'Rita Alvarez');
  assert.equal(document.getElementById('apptAddProduct').getAttribute('data-product'), '');

  fillLead(window, 'leaffilter');
  await window.saveNewAppointment();
  assert.equal(saved[1].product, 'leaffilter');
});

test('the saved product fills the confirmation, the quote, and stays changeable on the result', () => {
  const window = appWindow();
  const document = window.document;
  const lead = {
    id: 'lead-1',
    status: 'pending',
    customer_name: 'Rita Alvarez',
    customer_phone: '6095550101',
    customer_address: '18 Elm St',
    appointment_at: '2026-12-12T20:00:00.000Z',
    product: 'roofline'
  };
  const confirm = window.fillApptConfirm('See you [today/tomorrow] at [time] for [Product].', lead, '2026-12-12', 'Steve');
  assert.match(confirm, /roofline lighting/);
  assert.equal(window.fuProductLabel('roofline'), 'permanent lighting');
  assert.equal(window.fuProductLabel('leaffilter'), 'LeafFilter');

  window.applyActiveAppointment(lead);
  assert.equal(document.getElementById('qcProdBtnRoofline').classList.contains('active'), true);
  assert.equal(window.selectedResultProduct(), 'roofline');

  window.setResultProduct('leaffilter');
  assert.equal(window.selectedResultProduct(), 'leaffilter');
  window.esSetProduct('roofline');
  assert.equal(document.getElementById('esProdLtg').classList.contains('active'), true);
  window.esSetProduct('leaffilter');
  assert.equal(document.getElementById('esProdLf').classList.contains('active'), true);
});
