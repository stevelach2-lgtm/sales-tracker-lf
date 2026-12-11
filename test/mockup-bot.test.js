const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createHmac } = require('node:crypto');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const v2 = require('../lib/v2-logic.js');
const OWNER = v2.MOCKUP_OWNER_USER_ID;
const OTHER = '22222222-2222-4222-8222-222222222222';
const LEAD = '11111111-1111-4111-8111-111111111111';
const REQUEST = '33333333-3333-4333-8333-333333333333';

test('dispatch sends the shared webhook only for the owner', () => {
  const owner = v2.mockupDispatchTarget({
    userId: OWNER,
    ownerWebhook: 'https://owner.example/hook',
    ownWebhook: 'https://ignored.example/hook',
    ownKey: 'rep-key'
  });
  assert.equal(owner.kind, 'owner');
  assert.equal(owner.call, true);
  assert.equal(owner.url, 'https://owner.example/hook');
  assert.equal(owner.sendOwnerKey, true);

  const missing = v2.mockupDispatchTarget({ userId: OTHER, ownerWebhook: 'https://owner.example/hook' });
  assert.equal(missing.call, false);
  assert.equal(missing.kind, 'needs-setup');
  assert.equal(missing.url, '');

  const own = v2.mockupDispatchTarget({
    userId: OTHER,
    ownerWebhook: 'https://owner.example/hook',
    ownWebhook: 'https://rep.example/hook',
    ownKey: 'rep-key'
  });
  assert.equal(own.kind, 'own');
  assert.equal(own.url, 'https://rep.example/hook');
  assert.equal(own.sendOwnerKey, false);
  assert.equal(v2.mockupWebhookUrlOk('http://rep.example/hook'), false);
});

test('the routine prompt includes the style text and the app address', () => {
  const prompt = v2.mockupRoutinePrompt('https://sales-tracker-lf.vercel.app/');
  assert.match(prompt, /https:\/\/sales-tracker-lf\.vercel\.app\/api\/mockup-verify/);
  assert.match(prompt, /https:\/\/sales-tracker-lf\.vercel\.app\/api\/mockup-upload/);
  assert.ok(prompt.includes(v2.MOCKUP_STYLE));
  assert.match(prompt, /\/home\/box\/secrets\/mockup_upload_key/);
  assert.match(prompt, /Never text, email or contact the customer/);
  assert.equal(prompt.includes('MOCKUP_UPLOAD_SECRET'), false);
});

test('a non-owner without a webhook never calls the owner webhook', async () => {
  const { handlePost } = await import('../api/mockup-notify.mjs');
  const previousHook = process.env.MOCKUP_WEBHOOK_URL;
  const previousSecret = process.env.MOCKUP_UPLOAD_SECRET;
  const previousKey = process.env.MOCKUP_WEBHOOK_KEY;
  process.env.MOCKUP_WEBHOOK_URL = 'https://owner.example/hook';
  process.env.MOCKUP_UPLOAD_SECRET = 'shared-secret';
  process.env.MOCKUP_WEBHOOK_KEY = 'grok-sender-key';
  let called = false;
  try {
    const res = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
      body: JSON.stringify({ lead_id: LEAD })
    }), {
      requireUser: async () => ({ user: { id: OTHER }, token: 'token', response: null }),
      signPhoto: async () => { throw new Error('should not sign'); },
      fetch: async () => { called = true; return { ok: true, status: 200 }; },
      rest: async () => ({ ok: true, data: [{ mockups_enabled: true, mockup_webhook_url: null, mockup_upload_key: null }] })
    });
    const body = await res.json();
    assert.equal(body.needsSetup, true);
    assert.match(body.error, /Set up your own mockup bot/);
    assert.equal(called, false);
  } finally {
    if (previousHook == null) delete process.env.MOCKUP_WEBHOOK_URL;
    else process.env.MOCKUP_WEBHOOK_URL = previousHook;
    if (previousSecret == null) delete process.env.MOCKUP_UPLOAD_SECRET;
    else process.env.MOCKUP_UPLOAD_SECRET = previousSecret;
    if (previousKey == null) delete process.env.MOCKUP_WEBHOOK_KEY;
    else process.env.MOCKUP_WEBHOOK_KEY = previousKey;
  }
});

test('a non-owner webhook is signed with that rep key and not the owner sender key', async () => {
  const { handlePost } = await import('../api/mockup-notify.mjs');
  const previousHook = process.env.MOCKUP_WEBHOOK_URL;
  const previousSecret = process.env.MOCKUP_UPLOAD_SECRET;
  const previousKey = process.env.MOCKUP_WEBHOOK_KEY;
  process.env.MOCKUP_WEBHOOK_URL = 'https://owner.example/hook';
  process.env.MOCKUP_UPLOAD_SECRET = 'shared-secret';
  process.env.MOCKUP_WEBHOOK_KEY = 'grok-sender-key';
  let captured = null;
  try {
    const res = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
      body: JSON.stringify({ lead_id: LEAD, favorite_team: null })
    }), {
      requireUser: async () => ({ user: { id: OTHER }, token: 'token', response: null }),
      signPhoto: async () => 'https://signed.example/photo.jpg',
      fetch: async (url, options) => {
        captured = { url, headers: options.headers, body: options.body };
        return { ok: true, status: 200 };
      },
      rest: async (url, options) => {
        const target = String(url);
        if (target.includes('/rest/v1/app_settings')) {
          return { ok: true, data: [{ mockups_enabled: true, mockup_webhook_url: 'https://rep.example/hook', mockup_upload_key: 'rep-upload-key' }] };
        }
        if (target.includes('/rest/v1/mockup_requests') && options && options.method === 'POST') {
          const row = JSON.parse(options.body);
          return { ok: true, data: [row] };
        }
        if (target.includes('/rest/v1/leads') && (!options || options.method !== 'PATCH')) {
          return { ok: true, data: [{ id: LEAD, user_id: OTHER, mockup_before_path: 'user/lead/before.jpg' }] };
        }
        return { ok: true, data: [] };
      }
    });
    const body = await res.json();
    assert.equal(body.status, 'requested');
    assert.equal(captured.url, 'https://rep.example/hook');
    assert.equal(captured.headers.Authorization, undefined);
    assert.equal(JSON.stringify(captured.headers).includes('grok-sender-key'), false);
    assert.equal(JSON.stringify(captured.headers).includes('shared-secret'), false);
    const expected = createHmac('sha256', 'rep-upload-key').update(captured.headers['X-Mockup-Timestamp'] + '.' + captured.body).digest('hex');
    assert.equal(captured.headers['X-Mockup-Signature'], expected);
    const payload = JSON.parse(captured.body);
    assert.equal(payload.team, null);
    assert.equal(payload.variants[0].key, 'warm');
  } finally {
    if (previousHook == null) delete process.env.MOCKUP_WEBHOOK_URL;
    else process.env.MOCKUP_WEBHOOK_URL = previousHook;
    if (previousSecret == null) delete process.env.MOCKUP_UPLOAD_SECRET;
    else process.env.MOCKUP_UPLOAD_SECRET = previousSecret;
    if (previousKey == null) delete process.env.MOCKUP_WEBHOOK_KEY;
    else process.env.MOCKUP_WEBHOOK_KEY = previousKey;
  }
});

function uploadRest(userId) {
  return async (url, options) => {
    const target = String(url);
    if (target.includes('/rest/v1/app_settings')) {
      const hash = decodeURIComponent((target.split('mockup_key_hash=eq.')[1] || '').split('&')[0]);
      if (hash === require('node:crypto').createHash('sha256').update('rep-upload-key').digest('hex')) {
        return { ok: true, data: [{ user_id: OTHER, mockup_key_hash: hash }] };
      }
      return { ok: true, data: [] };
    }
    if (target.includes('/rest/v1/leads') && (!options || options.method !== 'PATCH')) {
      return { ok: true, data: [{ id: LEAD, user_id: userId, mockup_status: null }] };
    }
    if (target.includes('/rest/v1/mockup_requests') && (!options || options.method !== 'PATCH')) {
      return { ok: true, data: [{ request_id: REQUEST, lead_id: LEAD, user_id: OTHER, status: 'requested', created_at: new Date().toISOString() }] };
    }
    return { ok: true, status: 200, data: {} };
  };
}

test('a rep key can update only that rep lead, and a bad key is rejected', async () => {
  const { handlePost } = await import('../api/mockup-upload.mjs');
  const { resetMockupAuthFailures } = await import('../api/mockup-shared.mjs');
  resetMockupAuthFailures();
  const previousSecret = process.env.MOCKUP_UPLOAD_SECRET;
  const previousService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.MOCKUP_UPLOAD_SECRET = 'shared-secret';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  const readyBody = {
    lead_id: LEAD,
    request_id: REQUEST,
    status: 'in_progress'
  };
  try {
    const own = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer rep-upload-key' },
      body: JSON.stringify(readyBody)
    }), { rest: uploadRest(OTHER) });
    assert.equal(own.status, 200);

    const otherLead = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer rep-upload-key' },
      body: JSON.stringify(readyBody)
    }), { rest: uploadRest(OWNER) });
    assert.equal(otherLead.status, 403);

    const bad = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong-key' },
      body: JSON.stringify(readyBody)
    }), { rest: uploadRest(OTHER) });
    assert.equal(bad.status, 401);

    const ownerLead = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer shared-secret' },
      body: JSON.stringify({ lead_id: LEAD, status: 'in_progress' })
    }), { rest: uploadRest(OWNER) });
    assert.equal(ownerLead.status, 200);

    const ownerOnOther = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer shared-secret' },
      body: JSON.stringify({ lead_id: LEAD, status: 'in_progress' })
    }), { rest: uploadRest(OTHER) });
    assert.equal(ownerOnOther.status, 403);
  } finally {
    if (previousSecret == null) delete process.env.MOCKUP_UPLOAD_SECRET;
    else process.env.MOCKUP_UPLOAD_SECRET = previousSecret;
    if (previousService == null) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousService;
  }
});

test('verify accepts a fresh request for the key owner and rejects another lead', async () => {
  const { handlePost } = await import('../api/mockup-verify.mjs');
  const { resetMockupAuthFailures } = await import('../api/mockup-shared.mjs');
  resetMockupAuthFailures();
  const previousService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  const fresh = new Date().toISOString();
  const rest = async (url) => {
    const target = String(url);
    if (target.includes('mockup_key_hash')) {
      const hash = decodeURIComponent((target.split('mockup_key_hash=eq.')[1] || '').split('&')[0]);
      const expected = require('node:crypto').createHash('sha256').update('rep-upload-key').digest('hex');
      if (hash === expected) return { ok: true, data: [{ user_id: OTHER, mockup_key_hash: hash }] };
      return { ok: true, data: [] };
    }
    if (target.includes('request_id=eq.' + REQUEST)) {
      return { ok: true, data: [{ request_id: REQUEST, lead_id: LEAD, user_id: OTHER, status: 'requested', created_at: fresh }] };
    }
    return { ok: true, data: [] };
  };
  try {
    const ok = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer rep-upload-key' },
      body: JSON.stringify({ lead_id: LEAD, request_id: REQUEST })
    }), { rest });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).ok, true);

    const wrongLead = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer rep-upload-key' },
      body: JSON.stringify({ lead_id: '44444444-4444-4444-8444-444444444444', request_id: REQUEST })
    }), { rest });
    assert.equal(wrongLead.status, 404);

    const bad = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer nope' },
      body: JSON.stringify({ lead_id: LEAD, request_id: REQUEST })
    }), { rest });
    assert.equal(bad.status, 401);
  } finally {
    if (previousService == null) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousService;
  }
});

test('only the owner can save the Grok referral link', async () => {
  const { handlePost } = await import('../api/mockup-bot.mjs');
  const saved = [];
  const rest = async (url, options) => {
    saved.push(JSON.parse(options.body));
    return { ok: true, data: null };
  };
  const denied = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-bot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grok_referral_url: 'https://grok.example/join' })
  }), {
    requireUser: async () => ({ user: { id: OTHER }, token: 'token', response: null }),
    rest
  });
  assert.equal(denied.status, 403);
  assert.equal(saved.length, 0);

  const bad = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-bot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ webhook_url: 'http://rep.example/hook' })
  }), {
    requireUser: async () => ({ user: { id: OTHER }, token: 'token', response: null }),
    rest
  });
  assert.equal(bad.status, 400);

  const owner = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-bot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grok_referral_url: 'https://grok.example/join' })
  }), {
    requireUser: async () => ({ user: { id: OWNER }, token: 'token', response: null }),
    rest
  });
  assert.equal(owner.status, 200);
  assert.equal(saved[0].grok_referral_url, 'https://grok.example/join');
  assert.equal(saved[0].user_id, OWNER);
});

test('the setup popup points at Copy setup prompt and does not offer a Grok referral link', async () => {
  const htmlPath = path.join(__dirname, '..', 'index.html');
  let html = fs.readFileSync(htmlPath, 'utf8');
  assert.match(html, /Copy setup prompt/);
  assert.match(html, /Copy this prompt and paste it into your Grok Bot to set up mockups/);
  assert.equal(html.includes('Grok referral link'), false);
  assert.equal(html.includes('Set up Grok Bot'), false);
  assert.equal(html.includes('Use my own mockup bot'), false);
  assert.equal(html.includes('MOCKUP_UPLOAD_SECRET'), false);
  assert.equal(html.includes('SUPABASE_SERVICE_ROLE'), false);
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  const window = dom.window;
  const document = window.document;
  window.V2 = v2;
  window.openOwnMockupSetup();
  const popup = document.getElementById('ownMockupSetup');
  assert.ok(popup);
  assert.match(popup.textContent, /Copy setup prompt/);
  assert.equal(popup.querySelector('[data-grok-setup]'), null);
  assert.equal(popup.textContent.includes('Steve gets a reward'), false);
  assert.equal(popup.querySelector('[data-open-mockup-settings]').textContent, 'Open Profile');
  window.paintOwnMockupBot({ isOwner: true, ownWebhook: 'https://rep.example/hook', uploadKey: 'secret-key' });
  assert.equal(document.getElementById('ownMockupBot').style.display, 'none');
  window.paintOwnMockupBot({ isOwner: false, ownWebhook: '', uploadKey: '' });
  assert.equal(document.getElementById('ownMockupBot').style.display, 'block');
  assert.equal(document.getElementById('mockupConnectionStatus').textContent, 'Not connected');
  assert.equal(document.getElementById('mockupDisconnect').style.display, 'none');
  window.paintOwnMockupBot({ isOwner: false, ownWebhook: 'https://rep.example/hook', uploadKey: 'rep-key' });
  assert.equal(document.getElementById('mockupConnectionStatus').getAttribute('data-mockup-connection'), 'on');
  assert.equal(document.getElementById('mockupConnectionStatus').textContent, 'Connected ✓');
  assert.equal(document.getElementById('mockupDisconnect').style.display, 'inline');
});
