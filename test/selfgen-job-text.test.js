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

function sold(extra) {
  return Object.assign({
    id: 'sg-1',
    status: 'sold',
    self_gen: true,
    customer_name: 'David Hauge',
    job_number: '384454',
    sale_amount: 4000,
    commission_amount: 200,
    sales_date: '2026-12-07',
    install_date: '2026-12-08',
    product: 'leaffilter',
    selfgen_jobno_texted_at: null
  }, extra);
}

test('the text date is the Friday after install, and the next Friday when install is Friday', () => {
  const window = appWindow();
  assert.equal(window.selfGenJobTextFriday('2026-12-08'), '2026-12-11');
  assert.equal(window.selfGenJobTextFriday('2026-12-10'), '2026-12-11');
  assert.equal(window.selfGenJobTextFriday('2026-12-11'), '2026-12-18');
  assert.equal(window.selfGenJobTextFriday('2026-12-12'), '2026-12-18');
  assert.equal(window.selfGenJobTextFriday('2026-12-13'), '2026-12-18');
  assert.equal(window.selfGenJobTextFriday(''), '');
  assert.equal(window.selfGenJobTextFriday(null), '');
  assert.equal(window.selfGenJobTextLabel('2026-12-08'), 'Text job # Fri Dec 11');
  assert.equal(window.selfGenJobTextLabel(''), 'Text job # after install');
  assert.equal(window.selfGenJobTextLabel(null), 'Text job # after install');
});

test('an untexted self-gen bonus stays pending and out of the Commission Due total', () => {
  const window = appWindow();
  const company = {
    id: 'co-1',
    status: 'sold',
    self_gen: false,
    job_number: '101',
    install_date: '2026-12-09',
    commission_amount: 100,
    sale_amount: 3000
  };
  const jobs = [sold(), company];
  const before = window.commDueWeeksHtml(jobs, 5000, '2026-12-10');
  assert.match(before, /15% bonus \$525\.00 pending/);
  assert.match(before, /Text job # Fri Dec 11/);
  assert.match(before, /data-job-texted="0"/);
  assert.equal(before.includes('Overdue'), false);
  assert.match(before, /Total: \$300\.00/);
  const held = window.commDueWeekPay(jobs);
  assert.equal(held.pay, 300);
  assert.equal(held.bonus, 0);
  assert.equal(held.pending, 525);

  const late = window.commDueWeeksHtml(jobs, 5000, '2026-12-12');
  assert.match(late, /Text job # Fri Dec 11 · Overdue/);
  assert.match(late, /data-self-gen-text="overdue"/);
  assert.equal(window.commDueWeekPay(jobs).pay, 300);

  const releasedJobs = [sold({ selfgen_jobno_texted_at: '2026-12-11T16:00:00Z' }), company];
  const released = window.commDueWeeksHtml(releasedJobs, 5000, '2026-12-12');
  assert.match(released, /data-self-gen-bonus="1"/);
  assert.match(released, /data-job-texted="1"/);
  assert.equal(released.includes('pending'), false);
  assert.equal(released.includes('Text job #'), false);
  assert.match(released, /Total: \$825\.00/);
  const paid = window.commDueWeekPay(releasedJobs);
  assert.equal(paid.bonus, 525);
  assert.equal(paid.pending, 0);
  assert.equal(paid.pay, 825);
  assert.equal(window.leadPaycheck(sold()).pay, 725);
  assert.equal(window.commDuePaycheck(company).pay, 100);
});

test('a self-gen job with no install date says to text after install and does not release the bonus', () => {
  const window = appWindow();
  const waiting = sold({ id: 'wait-1', install_date: null, sale_amount: 2000, commission_amount: 50 });
  const html = window.commDueWaitingHtml([waiting], '2026-12-17');
  assert.match(html, /Text job # after install/);
  assert.match(html, /15% bonus \$225\.00 pending/);
  assert.match(html, /Commission \$50\.00/);
  assert.match(html, /data-self-gen-waiting="1"/);
  assert.equal(html.includes('Overdue'), false);
  const fig = window.commDuePaycheck(waiting);
  assert.equal(fig.pay, 50);
  assert.equal(fig.pendingBonus, 225);
  assert.equal(fig.bonus, 0);
  const textedEarly = sold({ install_date: null, selfgen_jobno_texted_at: '2026-12-01T12:00:00Z', sale_amount: 2000, commission_amount: 50 });
  assert.equal(window.commDuePaycheck(textedEarly).pendingBonus, 225);
  assert.equal(window.commDuePaycheck(textedEarly).pay, 50);
});

test('history cards keep the customer name and offer Job # texted only on tracked self-gen sales', () => {
  const window = appWindow();
  window.renderHist([
    sold(),
    sold({ id: 'ns-1', status: 'not_sold', customer_name: 'Pat Phone', not_sold_reasons: { label: 'No show' }, commission_amount: null, sale_amount: null }),
    sold({ id: 'cx-1', customer_name: 'Carol Cancelled', is_cancelled: true }),
    { id: 'plain-1', status: 'sold', customer_name: 'Rita Alvarez', sale_amount: 1000, sales_date: '2026-12-14', product: 'leaffilter' }
  ]);
  const cards = [...window.document.querySelectorAll('#histList .hcard')];
  assert.equal(cards.length, 4);
  assert.equal(cards[0].querySelector('.hcard-name').textContent, 'David Hauge');
  assert.match(cards[0].innerHTML, /data-job-texted="0"/);
  assert.match(cards[0].innerHTML, /Text job # Fri Dec 11/);
  assert.match(cards[0].querySelector('.hcard-main').textContent, /\$4,000/);
  assert.equal(cards[1].querySelector('[data-job-texted]'), null);
  assert.equal(cards[1].querySelector('.hcard-name').textContent, 'Pat Phone');
  assert.equal(cards[2].querySelector('[data-job-texted]'), null);
  assert.match(cards[2].textContent, /CANCELLED/);
  assert.equal(cards[3].querySelector('[data-job-texted]'), null);
  assert.equal(cards[3].querySelector('.hcard-name').textContent, 'Rita Alvarez');
});

test('marking Job # texted saves the timestamp and clearing it saves null', async () => {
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
  window._currentHistLeads = [sold()];
  window._histLeadsRaw = window._currentHistLeads;
  await window.toggleSelfGenJobTexted('sg-1', true);
  assert.equal(updates.length, 1);
  assert.ok(updates[0].selfgen_jobno_texted_at);
  assert.equal(window._currentHistLeads[0].selfgen_jobno_texted_at, updates[0].selfgen_jobno_texted_at);
  assert.equal(window.document.querySelector('[data-job-texted]').getAttribute('data-job-texted'), '1');

  await window.toggleSelfGenJobTexted('sg-1', false);
  assert.equal(updates[1].selfgen_jobno_texted_at, null);
  assert.equal(window._currentHistLeads[0].selfgen_jobno_texted_at, null);
  assert.equal(window.document.querySelector('[data-job-texted]').getAttribute('data-job-texted'), '0');
});

test('a missing column tells the rep instead of pretending the mark saved', async () => {
  const window = appWindow();
  const notes = [];
  window.toast = (msg) => notes.push(msg);
  window.sb = {
    from() {
      return {
        update() {
          return { eq: () => Promise.resolve({ error: { message: "Could not find the 'selfgen_jobno_texted_at' column of 'leads'" } }) };
        }
      };
    }
  };
  await window.toggleSelfGenJobTexted('sg-1', true);
  assert.match(notes.join(' '), /not in the database yet/);
});

test('the migration adds selfgen_jobno_texted_at and leaves leads RLS alone', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '2026-12-17_selfgen_jobno_texted.sql'), 'utf8');
  assert.match(sql, /add column if not exists selfgen_jobno_texted_at timestamptz/);
  assert.match(sql, /selfgen_jobno_texted_at/);
  assert.equal(/create policy/i.test(sql), false);
  assert.equal(/disable row level security/i.test(sql), false);
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /selfgen_jobno_texted_at/);
});
