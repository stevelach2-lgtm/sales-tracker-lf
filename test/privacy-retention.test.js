const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extractFunction(source, name) {
  const start = source.search(new RegExp('function ' + name + '\\s*\\('));
  if (start < 0) throw new Error('missing function ' + name);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

const api = new Function(
  ['baseJobNum', 'resultWhenLabel', 'resultListLabel', 'mileageStopAddress']
    .map(name => extractFunction(html, name)).join('\n') +
  '\nreturn { resultListLabel, mileageStopAddress };'
)();

test('a result label uses the appointment time and job number, never the customer name', () => {
  const label = api.resultListLabel({
    customer_name: 'Linda Coleman',
    customer_address: '10 Main St',
    customer_phone: '5555550100',
    sf_opportunity_name: 'Linda Coleman - 10 Main St',
    appointment_at: '2026-10-01T19:00:00.000Z',
    job_number: '1001 LTG'
  });
  assert.equal(label.includes('Linda'), false);
  assert.equal(label.includes('Main'), false);
  assert.equal(label.includes('555'), false);
  assert.match(label, /Oct 1/);
  assert.match(label, /3:00 PM/);
  assert.match(label, /Job #1001/);
});

test('mileage keeps a stored street when the lead address is already gone', () => {
  assert.equal(api.mileageStopAddress({ customer_address: '' }, { address: '10 Main St' }), '10 Main St');
  assert.equal(api.mileageStopAddress({ customer_address: '2 Pine St' }, { address: '10 Main St' }), '2 Pine St');
  assert.equal(api.mileageStopAddress({ customer_address: '  ' }, null), '');
});

test('history markup does not print a customer address', () => {
  assert.equal(html.includes('mapsDirLink(l.customer_address)'), false);
  assert.equal(html.includes('resultWhenLabel(l)'), true);
});

test('the retention migration does not rewrite existing lead rows', () => {
  const sql = fs.readFileSync(path.join(root, 'migrations', '2026-12-04_customer_pii_retention.sql'), 'utf8');
  const outsideFunctions = sql.replace(/\$\$[\s\S]*?\$\$/g, '');
  assert.equal(/update\s+public\.leads/i.test(outsideFunctions), false);
  assert.equal(/delete\s+from\s+public\.leads/i.test(outsideFunctions), false);
  const backfill = fs.readFileSync(path.join(root, 'scripts', 'backfill-customer-pii-DO-NOT-RUN.sql'), 'utf8');
  const live = backfill.split('\n').filter(line => !/^\s*--/.test(line)).join('\n');
  assert.equal(/update\s+public\.leads/i.test(live), false);
  assert.match(backfill, /DO NOT RUN/);
});

test('the phone sweep refuses a caller without the cron secret', async () => {
  const { GET } = await import('../api/sweep-phones.mjs');
  const res = await GET(new Request('https://sales-tracker-lf.vercel.app/api/sweep-phones'));
  assert.equal(res.status, 401);
});
