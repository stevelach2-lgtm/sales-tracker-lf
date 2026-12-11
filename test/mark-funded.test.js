const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const v2 = require('../lib/v2-logic.js');

function appWindow() {
  let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  return dom.window;
}

test('marking funded sets the existing flag and date, and unmarking clears both', () => {
  const window = appWindow();
  const on = window.fundedMarkPatch(true, '2026-12-11');
  assert.equal(on.is_funded, true);
  assert.equal(on.funded_at, '2026-12-11');
  const off = window.fundedMarkPatch(false, '2026-12-11');
  assert.equal(off.is_funded, false);
  assert.equal(off.funded_at, null);
  assert.equal(window.fundedBadgeText({ is_funded: true, funded_at: '2026-12-11' }), 'Funded 12/11/2026');
  assert.equal(window.fundedBadgeText({ is_funded: true, funded_at: '2026-12-11T15:00:00Z' }), 'Funded 12/11/2026');
  assert.equal(window.fundedBadgeText({ is_funded: false, funded_at: '2026-12-11' }), '');
  assert.equal(window.jobIsFunded({ is_funded: 'true' }), true);
});

test('a manual funded mark counts as expected pay, and an unmarked job stays waiting', () => {
  const job = { status: 'sold', commission_amount: 100, commission_paid: false, install_date: '2026-11-07', pay_push_weeks: 0 };
  const waiting = v2.classifyUnpaid([Object.assign({ is_funded: false }, job)], '2026-11-12');
  assert.equal(waiting.paysFriday, 0);
  assert.equal(waiting.waiting, 100);
  const marked = v2.classifyUnpaid([Object.assign({ is_funded: true }, job)], '2026-11-12');
  assert.equal(marked.paysFriday, 100);
  assert.equal(marked.waiting, 0);
});

test('Commission Due and Edit Lead offer Mark funded and show the badge', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /Mark funded/);
  assert.match(html, /Unmark funded/);
  assert.match(html, /toggleCommFunded/);
  assert.match(html, /id="markFundedChk"/);
  assert.match(html, /funded_at/);
  assert.match(html, /Funded is not in the database yet/);
  const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '2026-10-23_add_funded_flag.sql'), 'utf8');
  assert.match(sql, /is_funded boolean not null default false/);
  assert.match(sql, /funded_at date/);
});

test('the due row can mark and unmark funded without losing the list when the column is missing', async () => {
  const window = appWindow();
  const updates = [];
  window.sb = {
    from() {
      return {
        update(patch) {
          updates.push(patch);
          return {
            eq() {
              if (updates.length === 1) return Promise.resolve({ error: { message: "Could not find the 'funded_at' column of 'leads'" } });
              return Promise.resolve({ error: null });
            }
          };
        }
      };
    }
  };
  window.loadComm = () => { window._reloaded = true; };
  const toasts = [];
  window.toast = (msg) => { toasts.push(msg); };
  await window.toggleCommFunded('job-1', true);
  assert.equal(updates[0].is_funded, true);
  assert.equal(updates[0].funded_at, window.todayEtKey());
  assert.equal(updates[1].is_funded, true);
  assert.equal(updates[1].funded_at, undefined);
  assert.equal(window._reloaded, true);
  assert.equal(toasts[0], 'Marked funded');
});
