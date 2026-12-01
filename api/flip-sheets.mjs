// Google Sheets access for Flip Tracker.
// Uses a service account from env. Nothing here is committed as a secret.

import { createSign } from 'crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

function envOf(deps) {
  return (deps && deps.env) || process.env;
}

export function accountFromEnv(env) {
  const source = env || process.env;
  const raw = source.GOOGLE_SERVICE_ACCOUNT_JSON || '';
  if (raw.trim()) {
    let parsed;
    try { parsed = JSON.parse(raw); } catch (error) { parsed = null; }
    if (parsed && parsed.client_email && parsed.private_key) {
      return { email: parsed.client_email, key: String(parsed.private_key).replace(/\\n/g, '\n') };
    }
  }
  const email = source.GOOGLE_SERVICE_ACCOUNT_EMAIL || '';
  const key = (source.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!email || !key) return null;
  return { email, key };
}

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}

export function createSheets(deps) {
  const fetchFn = (deps && deps.fetch) || fetch;
  const env = envOf(deps);
  let cached = null;

  async function token() {
    const account = accountFromEnv(env);
    if (!account) return null;
    const now = Math.floor(Date.now() / 1000);
    if (cached && cached.exp > now + 60) return cached.value;
    const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = b64url(JSON.stringify({
      iss: account.email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600
    }));
    const unsigned = header + '.' + payload;
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    let signature;
    try {
      signature = signer.sign(account.key).toString('base64url');
    } catch (error) {
      return null;
    }
    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: unsigned + '.' + signature
    });
    const response = await fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token) return null;
    cached = { value: data.access_token, exp: now + (data.expires_in || 3600) };
    return cached.value;
  }

  async function batchGet(sheetId, ranges, valueRenderOption) {
    const access = await token();
    if (!access) {
      const error = new Error('not-configured');
      error.code = 'not-configured';
      throw error;
    }
    const url = new URL(SHEETS + '/' + encodeURIComponent(sheetId) + '/values:batchGet');
    for (const range of ranges) url.searchParams.append('ranges', range);
    url.searchParams.set('valueRenderOption', valueRenderOption);
    const response = await fetchFn(url, { headers: { Authorization: 'Bearer ' + access } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error && data.error.message ? data.error.message : 'sheet-read-failed');
      error.code = response.status === 403 || response.status === 404 ? 'not-shared' : 'sheet-read-failed';
      throw error;
    }
    return (data.valueRanges || []).map((range) => range.values || []);
  }

  async function batchUpdate(sheetId, data) {
    const access = await token();
    if (!access) {
      const error = new Error('not-configured');
      error.code = 'not-configured';
      throw error;
    }
    const response = await fetchFn(SHEETS + '/' + encodeURIComponent(sheetId) + '/values:batchUpdate', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + access,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(body.error && body.error.message ? body.error.message : 'sheet-write-failed');
      error.code = 'sheet-write-failed';
      throw error;
    }
    return body;
  }

  return {
    configured: () => !!accountFromEnv(env),
    email: () => {
      const account = accountFromEnv(env);
      return account ? account.email : '';
    },
    batchGet,
    batchUpdate
  };
}
