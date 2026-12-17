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

test('every history card leads with the customer full name and keeps the amount or reason', () => {
  const window = appWindow();
  const longName = 'Mr. and Mrs. Christopher Williamson-Smithington';
  window.renderHist([
    {
      id: 'sold-1',
      status: 'sold',
      customer_name: 'David Hauge',
      sale_amount: 6000,
      sales_date: '2026-12-16',
      product: 'leaffilter',
      customer_address: '313 willow grove rd',
      retail_percentage: 51.2,
      commission_percentage: 1
    },
    {
      id: 'ns-1',
      status: 'not_sold',
      customer_name: '   ',
      followup_name: 'Pat Phone',
      sales_date: '2026-12-15',
      product: 'leaffilter',
      not_sold_reasons: { label: 'Spouse not home' }
    },
    {
      id: 'cancel-1',
      status: 'sold',
      is_cancelled: true,
      customer_name: 'Carol Cancelled',
      sale_amount: 1000,
      sales_date: '2026-12-14',
      product: 'roofline'
    },
    {
      id: 'long-1',
      status: 'not_sold',
      customer_name: longName + '<img src=x>',
      sales_date: '2026-12-13',
      product: 'leaffilter',
      not_sold_reasons: { label: 'No show' }
    },
    {
      id: 'blank-1',
      status: 'not_sold',
      customer_name: '   ',
      followup_name: '',
      sales_date: '2026-12-12',
      product: 'leaffilter',
      notes: 'Left a card'
    }
  ]);

  const cards = [...window.document.querySelectorAll('#histList .hcard')];
  assert.equal(cards.length, 5);

  const names = cards.map(card => {
    const el = card.querySelector('.hcard-name');
    return el ? el.textContent : '';
  });
  assert.deepEqual(names, [
    'David Hauge',
    'Pat Phone',
    'Carol Cancelled',
    longName + '<img src=x>',
    ''
  ]);

  assert.equal(cards[0].querySelector('.hcard-name').getAttribute('title'), 'David Hauge');
  assert.match(cards[0].querySelector('.hcard-main').textContent, /\$6,000/);
  assert.match(cards[0].textContent, /Retail:/);
  assert.match(cards[1].querySelector('.hcard-main').textContent, /Spouse not home/);
  assert.match(cards[2].textContent, /CANCELLED/);
  assert.match(cards[2].querySelector('.hcard-main').textContent, /\$1,000/);
  assert.match(cards[3].querySelector('.hcard-main').textContent, /No show/);
  assert.equal(cards[3].querySelector('.hcard-name').innerHTML.includes('<img'), false);
  assert.equal(cards[3].querySelector('.hcard-name').innerHTML.includes('&lt;img'), true);
  assert.equal(cards[4].querySelector('.hcard-name'), null);
  assert.match(cards[4].querySelector('.hcard-main').textContent, /Left a card/);

  const name = cards[0].querySelector('.hcard-name');
  const main = cards[0].querySelector('.hcard-main');
  assert.ok(name.compareDocumentPosition(main) & window.Node.DOCUMENT_POSITION_FOLLOWING);

  const css = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const rule = css.slice(css.indexOf('.hcard-name {'), css.indexOf('.hbadge {'));
  assert.match(rule, /white-space:\s*nowrap/);
  assert.match(rule, /overflow:\s*hidden/);
  assert.match(rule, /text-overflow:\s*ellipsis/);
});
