const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const counts = require('../lib/day-counts.js');

function row(extra) {
  return Object.assign({
    id: 'row',
    customer_name: 'Pat',
    product: 'leaffilter',
    status: 'pending',
    sale_amount: null,
    is_cancelled: false,
    sales_date: null,
    appointment_at: null,
    job_number: null
  }, extra);
}

test('a not-sold day row shows Texted only after the special offer was tapped', () => {
  const stamped = row({
    id: 'ns',
    customer_name: 'Linda Coleman',
    status: 'not_sold',
    sales_date: '2026-12-09',
    special_offer_texted_at: '2026-12-09T19:22:00.000Z',
    not_sold_reasons: { label: 'Price' }
  });
  const plain = row({
    id: 'plain',
    customer_name: 'Pat Smith',
    status: 'not_sold',
    sales_date: '2026-12-09'
  });
  const sold = row({
    id: 'sold',
    customer_name: 'Sold Sam',
    status: 'sold',
    sales_date: '2026-12-09',
    sale_amount: 1000,
    special_offer_texted_at: '2026-12-09T19:22:00.000Z'
  });
  const model = counts.buildCalendar([stamped, plain, sold], {
    year: 2026,
    month: 12,
    today: '2026-12-09',
    selected: '2026-12-09'
  });
  const linda = model.detail.find(item => item.name === 'Linda Coleman');
  const pat = model.detail.find(item => item.name === 'Pat Smith');
  const sam = model.detail.find(item => item.name === 'Sold Sam');
  assert.equal(linda.specialTexted, true);
  assert.equal(pat.specialTexted, false);
  assert.equal(sam.specialTexted, false);
  const html = counts.renderCalendar(model);
  assert.match(html, /Linda Coleman/);
  const lindaBlock = html.slice(html.indexOf('Linda Coleman'), html.indexOf('Pat Smith'));
  assert.match(lindaBlock, /Texted/);
  const patBlock = html.slice(html.indexOf('Pat Smith'), html.indexOf('Sold Sam'));
  assert.equal(patBlock.includes('Texted'), false);
});

test('an appointment just before Eastern midnight counts on the previous day', () => {
  assert.equal(counts.etDayKey('2026-01-15T04:59:59.000Z'), '2026-01-14');
  assert.equal(counts.etDayKey('2026-01-15T05:00:00.000Z'), '2026-01-15');
  assert.equal(counts.etDayKey('2026-07-15T03:59:59.000Z'), '2026-07-14');
  assert.equal(counts.etDayKey('2026-07-15T04:00:00.000Z'), '2026-07-15');
  assert.equal(counts.etDayStartIso('2026-01-15'), '2026-01-15T05:00:00.000Z');
  assert.equal(counts.etDayStartIso('2026-07-15'), '2026-07-15T04:00:00.000Z');
  assert.equal(counts.etDayStartIso('2026-03-08'), '2026-03-08T05:00:00.000Z');
  assert.equal(counts.etDayStartIso('2026-11-01'), '2026-11-01T04:00:00.000Z');
  assert.equal(counts.etDayStartIso('2026-11-02'), '2026-11-02T05:00:00.000Z');
});

test('a combo pair with one job number is one lead and one sale, and cancelled sales are left out', () => {
  const rows = [
    row({
      id: 'lf',
      customer_name: 'Ann',
      job_number: '1001',
      product: 'leaffilter',
      status: 'sold',
      sales_date: '2026-12-02',
      appointment_at: '2026-12-02T15:00:00.000Z',
      sale_amount: 4000
    }),
    row({
      id: 'ltg',
      customer_name: 'Ann',
      job_number: '1001 LTG',
      product: 'roofline',
      status: 'sold',
      sales_date: '2026-12-02',
      appointment_at: '2026-12-02T15:00:00.000Z',
      sale_amount: 2000
    }),
    row({
      id: 'cancelled',
      customer_name: 'Bob',
      job_number: '1002',
      status: 'sold',
      is_cancelled: true,
      sales_date: '2026-12-03',
      appointment_at: '2026-12-03T16:00:00.000Z',
      sale_amount: 9000
    }),
    row({
      id: 'cancelled-text',
      customer_name: 'Cara',
      job_number: '1003',
      status: 'sold',
      is_cancelled: 'true',
      sales_date: '2026-12-03',
      appointment_at: '2026-12-03T18:00:00.000Z',
      sale_amount: 800
    }),
    row({
      id: 'solo',
      customer_name: 'Dee',
      job_number: '1004',
      status: 'sold',
      sales_date: '2026-12-04',
      appointment_at: '2026-12-01T15:00:00.000Z',
      sale_amount: '1500.50'
    }),
    row({
      id: 'nosale',
      customer_name: 'Eli',
      status: 'not_sold',
      sales_date: '2026-12-04',
      appointment_at: '2026-12-04T20:30:00.000Z',
      not_sold_reasons: { label: 'Price' }
    }),
    row({
      id: 'pending-late',
      customer_name: 'Fay',
      status: 'pending',
      appointment_at: '2026-12-05T04:30:00.000Z'
    }),
    row({
      id: 'walkin',
      customer_name: 'Gus',
      status: 'sold',
      sales_date: '2026-12-05',
      sale_amount: 600
    })
  ];

  const month = counts.buildCalendar(rows, {
    year: 2026,
    month: 12,
    product: 'all',
    today: '2026-12-01',
    selected: '2026-12-02'
  });

  assert.equal(month.days['2026-12-02'].leads, 1);
  assert.equal(month.days['2026-12-02'].sales, 1);
  assert.equal(month.days['2026-12-02'].dollars, 6000);
  assert.equal(month.days['2026-12-03'].leads, 2);
  assert.equal(month.days['2026-12-03'].sales, 0);
  assert.equal(month.days['2026-12-03'].dollars, 0);
  assert.equal(month.days['2026-12-01'].leads, 1);
  assert.equal(month.days['2026-12-01'].sales, 0);
  // 2026-12-05T04:30Z is still Dec 4 in Eastern time.
  assert.equal(month.days['2026-12-04'].leads, 2);
  assert.equal(month.days['2026-12-04'].sales, 1);
  assert.equal(month.days['2026-12-04'].dollars, 1500.5);
  assert.equal(month.days['2026-12-05'].leads, 1);
  assert.equal(month.days['2026-12-05'].sales, 1);
  assert.equal(month.days['2026-12-05'].dollars, 600);

  assert.equal(month.totals.leads, 7);
  assert.equal(month.totals.sales, 3);
  assert.equal(month.totals.dollars, 8100.5);
  assert.equal(month.totals.closeRate, 42.9);
  assert.equal(month.series.length, 31);
  assert.equal(month.series[0].date, '2026-12-01');
  assert.equal(month.series[1].sales, 1);

  assert.equal(month.weeks[0][0].date, '2026-11-29');
  assert.equal(month.weeks[0][0].inMonth, false);
  assert.equal(month.weeks[0][2].date, '2026-12-01');
  assert.equal(month.weeks[0][2].inMonth, true);
  assert.equal(month.weeks[month.weeks.length - 1][6].date, '2027-01-02');

  const detail = month.detail.map(item => item.name + ' ' + item.productLabel + ' ' + item.resultLabel);
  assert.deepEqual(detail, [
    'Ann LeafFilter Sold',
    'Ann Lighting Sold'
  ]);
});

test('product filter keeps one side of a combo and drops the other', () => {
  const rows = [
    row({
      id: 'lf',
      job_number: '55',
      product: 'leaffilter',
      status: 'sold',
      sales_date: '2026-12-02',
      appointment_at: '2026-12-02T15:00:00.000Z',
      sale_amount: 4000
    }),
    row({
      id: 'ltg',
      job_number: '55 ltg',
      product: 'roofline',
      status: 'sold',
      sales_date: '2026-12-02',
      appointment_at: '2026-12-02T15:00:00.000Z',
      sale_amount: 2000
    })
  ];
  const lighting = counts.buildCalendar(rows, { year: 2026, month: 12, product: 'roofline', today: '2026-12-02' });
  assert.equal(lighting.totals.leads, 1);
  assert.equal(lighting.totals.sales, 1);
  assert.equal(lighting.totals.dollars, 2000);
  assert.equal(lighting.totals.closeRate, 100);

  const gutters = counts.buildCalendar(rows, { year: 2026, month: 12, product: 'leaffilter', today: '2026-12-02' });
  assert.equal(gutters.totals.dollars, 4000);
  assert.equal(gutters.days['2026-12-02'].sales, 1);
});

test('two sold rows with no shared job number stay two sales', () => {
  const rows = [
    row({ id: 'a', status: 'sold', sales_date: '2026-12-08', appointment_at: '2026-12-08T15:00:00.000Z', sale_amount: 100, job_number: '' }),
    row({ id: 'b', status: 'sold', sales_date: '2026-12-08', appointment_at: '2026-12-08T18:00:00.000Z', sale_amount: 200, job_number: null })
  ];
  const month = counts.buildCalendar(rows, { year: 2026, month: 12, product: 'all', today: '2026-12-08' });
  assert.equal(month.days['2026-12-08'].leads, 2);
  assert.equal(month.days['2026-12-08'].sales, 2);
  assert.equal(month.days['2026-12-08'].dollars, 300);
});

test('calendar markup marks sale days and escapes the customer name', () => {
  const rows = [
    row({
      id: 'lf',
      customer_name: '<img src=x onerror=alert(1)>',
      job_number: '9',
      status: 'sold',
      sales_date: '2026-12-02',
      appointment_at: '2026-12-02T15:00:00.000Z',
      sale_amount: 100
    })
  ];
  const model = counts.buildCalendar(rows, {
    year: 2026,
    month: 12,
    product: 'all',
    today: '2026-12-01',
    selected: '2026-12-02'
  });
  const html = counts.renderCalendar(model);
  assert.match(html, /cal-sale/);
  assert.equal(html.includes('<img'), false);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /December 2026/);
  assert.match(html, /\$100/);
  assert.match(html, /LeafFilter/);
  assert.match(html, /Sold/);
});

test('opening Day by day loads this month and lists the tapped day', async () => {
  const { JSDOM } = require('jsdom');
  let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, {
    url: 'https://sales-tracker-lf.vercel.app/',
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });
  const window = dom.window;
  const document = window.document;
  window.DayCounts = counts;

  const clock = window.etClock(new Date());
  const today = clock.key;
  const range = counts.visibleRange(clock.y, clock.m);
  const calls = [];
  const rows = [{
    id: 'ann',
    customer_name: 'Ann',
    product: 'leaffilter',
    status: 'sold',
    is_cancelled: false,
    sales_date: today,
    appointment_at: counts.etDayStartIso(today),
    sale_amount: 100,
    job_number: '77'
  }];
  function chain() {
    const filters = [];
    const api = {
      select() { return api; },
      gte(column, value) { filters.push(['gte', column, value]); return api; },
      lte(column, value) { filters.push(['lte', column, value]); return api; },
      lt(column, value) { filters.push(['lt', column, value]); return api; },
      then(resolve, reject) {
        calls.push(filters.slice());
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      }
    };
    return api;
  }
  window.sb = { from: () => chain() };

  await window.openDayCalendar();

  assert.equal(document.getElementById('n-hist').classList.contains('active'), true);
  assert.equal(document.getElementById('htab-cal').classList.contains('active'), true);
  assert.equal(document.getElementById('histCalSection').style.display, 'block');
  assert.equal(document.getElementById('histLeadsSection').style.display, 'none');
  const body = document.getElementById('dayCalBody');
  assert.match(body.innerHTML, /cal-sale/);
  assert.match(body.textContent, /Ann/);
  assert.match(body.textContent, /LeafFilter/);
  assert.match(body.textContent, /Sold/);

  const saleQuery = calls.find(filters => filters.some(part => part[1] === 'sales_date'));
  const apptQuery = calls.find(filters => filters.some(part => part[1] === 'appointment_at'));
  assert.deepEqual(saleQuery, [['gte', 'sales_date', range.start], ['lte', 'sales_date', range.end]]);
  assert.deepEqual(apptQuery, [
    ['gte', 'appointment_at', range.appointmentFrom],
    ['lt', 'appointment_at', range.appointmentTo]
  ]);

  const other = today.endsWith('-01') ? today.slice(0, 8) + '02' : today.slice(0, 8) + '01';
  window.selectDayCalendar(other);
  assert.match(document.getElementById('dayCalBody').textContent, /No leads this day/);
  window.setDayCalProduct('roofline');
  window.selectDayCalendar(today);
  assert.match(document.getElementById('dayCalBody').textContent, /No leads this day/);
  window.setDayCalProduct('all');
  assert.match(document.getElementById('dayCalBody').textContent, /Ann/);
});

test('the calendar is opened from the dashboard and from History', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="openDayCalendar"/);
  assert.match(html, /id="htab-cal"/);
  assert.match(html, /openDayCalendar\(/);
  assert.match(html, /lib\/day-counts\.js/);
  const nav = html.slice(html.indexOf('<nav class="nav">'), html.indexOf('</nav>'));
  assert.equal((nav.match(/class="ni/g) || []).length, 5);
});
