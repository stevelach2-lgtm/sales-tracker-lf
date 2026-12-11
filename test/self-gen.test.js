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

test('self-gen adds 15% of the sold price after the $500 admin fee and leaves regular commission alone', () => {
  const window = appWindow();
  const regular = window.saleCommission({ retail: 3900, sold: 4000, financeRatePct: 0 });
  assert.equal(Math.round(regular.total * 10) / 10, 588.8);
  assert.equal(regular.selfGenBonus, 0);
  assert.equal(Math.round(regular.pay * 10) / 10, 588.8);

  const selfGen = window.saleCommission({ retail: 3900, sold: 4000, financeRatePct: 0, selfGen: true });
  assert.equal(Math.round(selfGen.total * 10) / 10, 588.8);
  assert.equal(selfGen.selfGenBonus, 525);
  assert.equal(Math.round(selfGen.pay * 100) / 100, Math.round((588.8 + 525) * 100) / 100);
  assert.equal(window.selfGenBonusAmount(400), 0);
  assert.equal(window.commissionStored(selfGen.pay, true, 4000), Math.round(selfGen.total * 100) / 100);
  assert.equal(window.commissionStored(588.8, false, 4000), 588.8);
});

test('a self-gen paycheck adds the bonus once, including older rows marked only by lead type', () => {
  const window = appWindow();
  const saved = window.leadPaycheck({
    status: 'sold',
    self_gen: true,
    sale_amount: 4000,
    commission_amount: 588.8
  });
  assert.equal(saved.bonus, 525);
  assert.equal(saved.pay, Math.round((588.8 + 525) * 100) / 100);

  const legacy = window.leadPaycheck({
    status: 'sold',
    lead_type: 'self_gen',
    sale_amount: 4500,
    commission_amount: 200
  });
  assert.equal(legacy.bonus, 600);
  assert.equal(legacy.pay, 800);

  const company = window.leadPaycheck({
    status: 'sold',
    self_gen: false,
    lead_type: 'company',
    sale_amount: 4000,
    commission_amount: 588.8
  });
  assert.equal(company.bonus, 0);
  assert.equal(company.pay, 588.8);

  const missing = window.leadPaycheck({ status: 'sold', self_gen: true, sale_amount: 4000, commission_amount: null });
  assert.equal(missing.has, false);
  assert.equal(missing.bonus, 0);
});

test('Add Lead is on the dashboard and self-gen defaults to No', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const dash = html.slice(html.indexOf('id="p-dash"'), html.indexOf('id="p-hist"'));
  assert.match(dash, /id="dashAddLead"/);
  assert.match(dash, />\s*\+ Add Lead\s*</);
  assert.match(dash, /id="apptAddForm"/);
  assert.match(dash, /Self-generated lead\?/);
  assert.match(dash, /data-self-gen="no"/);
  const quote = html.slice(html.indexOf('id="p-quote"'), html.indexOf('id="bizCardOverlay"'));
  assert.equal(quote.includes('id="apptAddForm"'), false);
  assert.equal(quote.includes('+ Add appointment'), false);
  assert.match(html, /Self-gen bonus \(15%\)/);
  assert.match(html, /15% bonus/);
});

test('Commission Due marks a self-gen job and adds the bonus to that week total', () => {
  const window = appWindow();
  const jobs = [
    { id: 'a', job_number: '100', install_date: '2026-12-08', sales_date: '2026-12-07', commission_amount: 200, commission_paid: false, sale_amount: 4000, self_gen: true, status: 'sold' },
    { id: 'b', job_number: '101', install_date: '2026-12-09', sales_date: '2026-12-07', commission_amount: 100, commission_paid: false, sale_amount: 3000, self_gen: false, lead_type: 'company', status: 'sold' }
  ];
  const html = window.commDueWeeksHtml(jobs, 5000, new Date('2026-12-10T15:00:00Z'));
  assert.match(html, /Self-gen/);
  assert.match(html, /15% bonus/);
  assert.match(html, /\$525\.00/);
  const weekPay = window.commDueWeekPay(jobs);
  assert.equal(weekPay.bonus, 525);
  assert.equal(weekPay.pay, 200 + 525 + 100);
});
