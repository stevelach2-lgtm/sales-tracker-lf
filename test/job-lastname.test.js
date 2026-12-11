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

test('last name is the last word, skipping Jr, Sr, II, and III', () => {
  const window = appWindow();
  assert.equal(window.customerLastName('Mary Ann Smith'), 'Smith');
  assert.equal(window.customerLastName('  John Smith Jr. '), 'Smith');
  assert.equal(window.customerLastName('Pat Jones Sr'), 'Jones');
  assert.equal(window.customerLastName('Ann Lee III'), 'Lee');
  assert.equal(window.customerLastName('Bob Hill II'), 'Hill');
  assert.equal(window.customerLastName('Smith'), 'Smith');
  assert.equal(window.customerLastName(''), '');
  assert.equal(window.customerLastName('   '), '');
  assert.equal(window.customerLastName('Jr'), '');
});

test('the job line keeps the number alone when the name is missing', () => {
  const window = appWindow();
  assert.equal(window.jobWithLastName('F123-456789', 'Rita Alvarez'), 'F123-456789 · Alvarez');
  assert.equal(window.jobWithLastName('F123-456789', 'Sam Smith Jr'), 'F123-456789 · Smith');
  assert.equal(window.jobWithLastName('F123-456789', ''), 'F123-456789');
  assert.equal(window.jobWithLastName('F123-456789', '   '), 'F123-456789');
  assert.equal(window.jobWithLastName('', 'Rita Alvarez'), '');
});

test('Commission Due and the paycheck list both put the last name on the job number', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const due = html.slice(html.indexOf('async function loadComm'), html.indexOf('async function toggleCommFunded'));
  const summary = html.slice(html.indexOf('async function loadCommSummary'), html.indexOf('async function exportCommPDF'));
  assert.match(due, /jobWithLastName\(j\.job_number, j\.customer_name\)/);
  assert.match(due, /customer_name/);
  assert.match(summary, /jobWithLastName\(j\.job_number, j\.customer_name\)/);
  assert.match(summary, /customer_name/);
});
