// POST /api/signup
// A rep sends an invite code, email, and password. The code is compared to
// INVITE_CODE on the server. A match creates a confirmed user with the
// service role, so signup does not send a confirmation email.
// The service role key never goes to the browser. This route does not read
// or copy any existing rep's leads, sales, or settings.

import { createHash, timingSafeEqual } from 'crypto';
import { SUPABASE_URL, json } from './_auth.mjs';

function configuredCode(deps) {
  if (deps && Object.prototype.hasOwnProperty.call(deps, 'inviteCode')) {
    return String(deps.inviteCode || '').trim();
  }
  return String(process.env.INVITE_CODE || '').trim();
}

function configuredKey(deps) {
  if (deps && Object.prototype.hasOwnProperty.call(deps, 'serviceKey')) {
    return String(deps.serviceKey || '').trim();
  }
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function codesMatch(given, expected) {
  const a = createHash('sha256').update(String(given)).digest();
  const b = createHash('sha256').update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

function emailOk(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 320;
}

function alreadyRegistered(payload) {
  const text = String(
    (payload && (payload.msg || payload.message || payload.error_description || payload.error)) || ''
  );
  return /already been registered|already registered|already exists|user already/i.test(text);
}

async function handlePost(request, deps) {
  const expected = configuredCode(deps);
  const key = configuredKey(deps);
  if (!expected || !key) {
    return json(503, { error: 'Invite signup is not set up yet. Ask Steve to add the invite code.' });
  }

  let body = {};
  try {
    body = await request.json();
  } catch (error) {
    return json(400, { error: 'Enter an invite code, email, and password.' });
  }

  const code = String(body.code || body.inviteCode || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!codesMatch(code, expected)) {
    return json(403, { error: 'That invite code is not right.' });
  }
  if (!emailOk(email)) return json(400, { error: 'Enter a valid email.' });
  if (password.length < 6 || password.length > 72) {
    return json(400, { error: 'Password must be at least 6 characters.' });
  }

  const fetchFn = (deps && deps.fetch) || fetch;
  const url = String((deps && deps.supabaseUrl) || SUPABASE_URL).replace(/\/$/, '');
  let response;
  try {
    response = await fetchFn(url + '/auth/v1/admin/users', {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: email,
        password: password,
        email_confirm: true,
        app_metadata: { invite_accepted: true }
      })
    });
  } catch (error) {
    return json(502, { error: 'Could not create the account.' });
  }

  let payload = {};
  try {
    payload = await response.json();
  } catch (error) {
    payload = {};
  }
  if (!response.ok) {
    if (alreadyRegistered(payload)) {
      return json(409, { error: 'That email already has an account. Sign in instead.' });
    }
    return json(400, { error: 'Could not create the account.' });
  }
  if (!payload || !payload.id) return json(502, { error: 'Could not create the account.' });
  return json(200, { ok: true });
}

export async function POST(request) {
  return handlePost(request);
}

export default {
  async fetch(request) {
    if (!request || request.method !== 'POST') {
      return json(405, { error: 'POST only' }, { Allow: 'POST' });
    }
    return handlePost(request);
  }
};

export { handlePost };
