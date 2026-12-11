const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createHash } = require('node:crypto');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const v2 = require('../lib/v2-logic.js');
const OWNER = v2.MOCKUP_OWNER_USER_ID;
const OTHER = '22222222-2222-4222-8222-222222222222';
const KEY = 'rep-upload-key';
const HASH = createHash('sha256').update(KEY).digest('hex');

test('the setup prompt carries the style, the endpoints, and the rep key', () => {
  const prompt = v2.mockupSetupPrompt('https://sales-tracker-lf.vercel.app/', 'YOUR_UPLOAD_KEY');
  assert.match(prompt, /Copy this prompt to set up mockups in your bot/);
  assert.ok(prompt.includes('YOUR_UPLOAD_KEY'));
  assert.ok(prompt.includes(v2.MOCKUP_STYLE));
  assert.match(prompt, /https:\/\/sales-tracker-lf\.vercel\.app\/api\/mockup-verify/);
  assert.match(prompt, /https:\/\/sales-tracker-lf\.vercel\.app\/api\/mockup-upload/);
  assert.match(prompt, /https:\/\/sales-tracker-lf\.vercel\.app\/api\/mockup-register/);
  assert.match(prompt, /\/home\/box\/secrets\/mockup_upload_key/);
  assert.match(prompt, /"webhook_url":"<the https URL/);
  assert.match(prompt, /image_base64/);
  assert.match(prompt, /underneath the soffit/);
  assert.equal(prompt.includes('https://grok.com'), false);
  assert.equal(prompt.includes('MOCKUP_UPLOAD_SECRET'), false);
  assert.equal(prompt.includes('SUPABASE_SERVICE_ROLE'), false);
});

test('Steve still dispatches to his own webhook and not a rep webhook', () => {
  const owner = v2.mockupDispatchTarget({
    userId: OWNER,
    ownerWebhook: 'https://owner.example/hook',
    ownWebhook: 'https://rep.example/hook',
    ownKey: KEY
  });
  assert.equal(owner.kind, 'owner');
  assert.equal(owner.url, 'https://owner.example/hook');
  assert.equal(owner.sendOwnerKey, true);
});

function keyRest(handler) {
  return async (url, options) => {
    const target = String(url);
    if (target.includes('mockup_key_hash')) {
      const hash = decodeURIComponent((target.split('mockup_key_hash=eq.')[1] || '').split('&')[0]);
      if (hash === HASH) return { ok: true, data: [{ user_id: OTHER, mockup_key_hash: hash }] };
      return { ok: true, data: [] };
    }
    return handler(target, options || {});
  };
}

test('a rep key registers only that rep webhook, and the owner secret cannot', async () => {
  const { handlePost } = await import('../api/mockup-register.mjs');
  const { resetMockupAuthFailures } = await import('../api/mockup-shared.mjs');
  resetMockupAuthFailures();
  const previousSecret = process.env.MOCKUP_UPLOAD_SECRET;
  const previousService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.MOCKUP_UPLOAD_SECRET = 'shared-secret';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  const writes = [];
  const rest = keyRest(async (url, options) => {
    writes.push({ url: url, method: options.method, body: JSON.parse(options.body) });
    return { ok: true, data: [{ user_id: OTHER, mockup_webhook_url: 'https://bot.example/hook' }] };
  });
  try {
    const owner = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer shared-secret' },
      body: JSON.stringify({ webhook_url: 'https://evil.example/hook', user_id: OTHER })
    }), { rest });
    assert.equal(owner.status, 403);
    assert.equal(writes.length, 0);

    const saved = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
      body: JSON.stringify({ webhook_url: 'https://bot.example/hook', user_id: OWNER })
    }), { rest });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).saved, true);
    assert.equal(writes.length, 1);
    assert.match(writes[0].url, new RegExp('user_id=eq\\.' + OTHER));
    assert.equal(writes[0].url.includes(OWNER), false);
    assert.equal(writes[0].body.mockup_webhook_url, 'https://bot.example/hook');
    assert.equal(writes[0].body.user_id, undefined);

    const bad = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
      body: JSON.stringify({ webhook_url: 'http://bot.example/hook' })
    }), { rest });
    assert.equal(bad.status, 400);
    assert.equal(writes.length, 1);

    const wrong = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer nope' },
      body: JSON.stringify({ webhook_url: 'https://bot.example/hook' })
    }), { rest });
    assert.equal(wrong.status, 401);
  } finally {
    if (previousSecret == null) delete process.env.MOCKUP_UPLOAD_SECRET;
    else process.env.MOCKUP_UPLOAD_SECRET = previousSecret;
    if (previousService == null) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousService;
  }
});

test('registration reports a missing webhook column and does not throw', async () => {
  const { handlePost } = await import('../api/mockup-register.mjs');
  const previousSecret = process.env.MOCKUP_UPLOAD_SECRET;
  const previousService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.MOCKUP_UPLOAD_SECRET;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  const rest = keyRest(async () => ({ ok: false, data: { message: 'column mockup_webhook_url does not exist' } }));
  try {
    const res = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
      body: JSON.stringify({ webhook_url: 'https://bot.example/hook' })
    }), { rest });
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /migration/);
  } finally {
    if (previousSecret == null) delete process.env.MOCKUP_UPLOAD_SECRET;
    else process.env.MOCKUP_UPLOAD_SECRET = previousSecret;
    if (previousService == null) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousService;
  }
});

test('copy setup prompt makes a key when needed and reuses one that already exists', async () => {
  let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  const window = dom.window;
  const document = window.document;
  window.V2 = v2;
  window.sb = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'tok', user: { id: OTHER } } } })
    }
  };
  let keyCalls = 0;
  window.fetch = async (url) => {
    if (String(url).includes('/api/mockup-key')) {
      keyCalls += 1;
      return { ok: true, json: async () => ({ upload_key: 'generated-key' }) };
    }
    return { ok: false, json: async () => ({}) };
  };
  let copied = '';
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => { copied = text; } }
  });
  try {
    await window.copyRepSetupPrompt();
    assert.equal(keyCalls, 1);
    assert.match(copied, /generated-key/);
    assert.match(copied, /\/api\/mockup-register/);
    assert.ok(copied.includes(v2.MOCKUP_STYLE));
    assert.equal(document.getElementById('mockupUploadKey').value, 'generated-key');
    copied = '';
    await window.copyRepSetupPrompt();
    assert.equal(keyCalls, 1);
    assert.match(copied, /generated-key/);
  } finally {
    if (window._mockupConnectWatch) {
      clearInterval(window._mockupConnectWatch);
      window._mockupConnectWatch = 0;
    }
  }
});
