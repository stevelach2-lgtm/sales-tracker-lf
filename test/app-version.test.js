const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const appVersion = require('../lib/app-version.js');

test('a different deploy offers a refresh and dev does not', () => {
  assert.equal(appVersion.CHECK_MS, 5 * 60 * 1000);
  assert.equal(appVersion.BANNER_TEXT, 'A new version of the app is available. Tap to refresh.');
  assert.equal(appVersion.shouldOfferUpdate('aaa111', 'bbb222'), true);
  assert.equal(appVersion.shouldOfferUpdate('aaa111', 'aaa111'), false);
  assert.equal(appVersion.shouldOfferUpdate('dev', 'bbb222'), false);
  assert.equal(appVersion.shouldOfferUpdate('aaa111', 'dev'), false);
  assert.equal(appVersion.shouldOfferUpdate('', 'bbb222'), false);
  const next = appVersion.refreshUrl('https://sales-tracker-lf.vercel.app/?v2preview=1', 'bbb222');
  const url = new URL(next);
  assert.equal(url.searchParams.get('v'), 'bbb222');
  assert.equal(url.searchParams.get('v2preview'), '1');
});

test('stamping a deploy cache-busts the lib scripts and records the same version', () => {
  const html = '<meta name="app-version" content="dev"><script src="lib/v2-logic.js"></script><script src="lib/app-version.js"></script>';
  const stamped = appVersion.stampHtml(html, 'abc1234');
  assert.match(stamped, /content="abc1234"/);
  assert.match(stamped, /lib\/v2-logic\.js\?v=abc1234/);
  assert.match(stamped, /lib\/app-version\.js\?v=abc1234/);
  assert.equal(appVersion.stampHtml(html, 'dev'), html);
});

test('a waiting service worker is activated only when the user refreshes', () => {
  const idle = appVersion.serviceWorkerPlan({ waiting: null });
  assert.equal(idle.update, false);
  assert.equal(idle.skipWaiting, false);
  const waiting = appVersion.serviceWorkerPlan({ waiting: { postMessage() {} } });
  assert.equal(waiting.update, true);
  assert.equal(waiting.skipWaiting, true);
});

function appWindow() {
  let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  dom.window.AppVersion = appVersion;
  return dom.window;
}

test('a newer server version shows the banner and leaves the form alone until tap', async () => {
  const window = appWindow();
  const document = window.document;
  document.querySelector('meta[name="app-version"]').setAttribute('content', 'aaa111');
  const name = document.getElementById('apptAddName');
  name.value = 'Rita Alvarez';
  window.fetch = async (url, options) => {
    assert.match(String(url), /version\.json/);
    assert.equal(options.cache, 'no-store');
    return { ok: true, json: async () => ({ version: 'bbb222' }) };
  };
  await window.checkAppVersion();
  const banner = document.getElementById('appUpdateBanner');
  assert.equal(banner.hidden, false);
  assert.equal(banner.textContent, 'A new version of the app is available. Tap to refresh.');
  assert.equal(name.value, 'Rita Alvarez');
  assert.equal(window.location.href.includes('v=bbb222'), false);

  let posted = 0;
  window.navigator.serviceWorker = {
    getRegistration: async () => ({ waiting: { postMessage() { posted += 1; } } })
  };
  try { window.refreshAppVersion(); } catch (e) {}
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(posted, 1);
  assert.match(window._appRefreshUrl, /[?&]v=bbb222/);
  assert.equal(name.value, 'Rita Alvarez');
});

test('the page checks on load, when it is visible again, and every five minutes', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const start = html.indexOf('function startAppVersionWatch');
  const slice = html.slice(start, start + 700);
  assert.match(slice, /visibilitychange/);
  assert.match(slice, /document\.visibilityState === 'visible'/);
  assert.match(slice, /addEventListener\('focus'/);
  assert.match(slice, /setInterval\(checkAppVersion/);
  assert.match(html, /startAppVersionWatch\(\)/);
  assert.match(html, /cache: 'no-store'/);
  assert.match(html, /SKIP_WAITING/);
});
