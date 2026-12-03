const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

function signupRequest(body) {
  return new Request('https://sales-tracker-lf.vercel.app/api/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('signup stays closed until the invite code and service role are set', async () => {
  const { handlePost } = await import('../api/signup.mjs');
  const res = await handlePost(signupRequest({
    code: 'anything',
    email: 'rep@example.com',
    password: 'secret12'
  }), { inviteCode: '', serviceKey: '', fetch: async () => { throw new Error('should not call'); } });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.match(body.error, /invite code/i);
  assert.equal(JSON.stringify(body).includes('service'), false);
});

test('a wrong invite code does not create a user', async () => {
  const { handlePost } = await import('../api/signup.mjs');
  let called = false;
  const res = await handlePost(signupRequest({
    code: 'nope',
    email: 'rep@example.com',
    password: 'secret12'
  }), {
    inviteCode: 'right-code',
    serviceKey: 'service-role-test',
    fetch: async () => { called = true; throw new Error('should not call'); }
  });
  assert.equal(res.status, 403);
  assert.equal(called, false);
  const body = await res.json();
  assert.match(body.error, /invite code/i);
  assert.equal(JSON.stringify(body).includes('right-code'), false);
  assert.equal(JSON.stringify(body).includes('service-role-test'), false);
});

test('a matching code creates a confirmed user and does not echo secrets', async () => {
  const { handlePost } = await import('../api/signup.mjs');
  const calls = [];
  const res = await handlePost(signupRequest({
    code: 'right-code',
    email: 'Rep@Example.com',
    password: 'secret12'
  }), {
    inviteCode: 'right-code',
    serviceKey: 'service-role-test',
    supabaseUrl: 'https://example.supabase.co',
    fetch: async (url, options) => {
      calls.push({ url: String(url), options: options });
      return new Response(JSON.stringify({ id: 'user-new', email: 'rep@example.com' }), { status: 200 });
    }
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(JSON.stringify(body).includes('secret12'), false);
  assert.equal(JSON.stringify(body).includes('right-code'), false);
  assert.equal(JSON.stringify(body).includes('service-role-test'), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.supabase.co/auth/v1/admin/users');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer service-role-test');
  assert.equal(calls[0].options.headers.apikey, 'service-role-test');
  const sent = JSON.parse(calls[0].options.body);
  assert.equal(sent.email, 'rep@example.com');
  assert.equal(sent.password, 'secret12');
  assert.equal(sent.email_confirm, true);
  assert.equal(sent.app_metadata.invite_accepted, true);
  assert.equal(sent.user_metadata, undefined);
});

test('an email that already has an account is told to sign in', async () => {
  const { handlePost } = await import('../api/signup.mjs');
  const res = await handlePost(signupRequest({
    code: 'right-code',
    email: 'rep@example.com',
    password: 'secret12'
  }), {
    inviteCode: 'right-code',
    serviceKey: 'service-role-test',
    fetch: async () => new Response(JSON.stringify({
      msg: 'A user with this email address has already been registered'
    }), { status: 422 })
  });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.match(body.error, /sign in/i);
});

test('signup does not read leads or pin a user id', () => {
  const apiDir = path.join(__dirname, '..', 'api');
  const signup = fs.readFileSync(path.join(apiDir, 'signup.mjs'), 'utf8');
  assert.equal(signup.includes('/rest/v1/leads'), false);
  assert.equal(signup.includes('signUp'), false);
  const files = fs.readdirSync(apiDir).filter(name => name.endsWith('.mjs'));
  files.forEach(name => {
    const source = fs.readFileSync(path.join(apiDir, name), 'utf8');
    assert.equal(/user_id\s*[:=]\s*['"][0-9a-f-]{36}['"]/i.test(source), false, name);
  });
});
