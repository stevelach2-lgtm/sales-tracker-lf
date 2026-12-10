// POST /api/mockup-bot
// Login required. Saves the signed-in rep's own webhook URL.
// The Grok referral link can be changed only by the owner.
// Neither value is another person's secret.

import { json, requireUser } from './_auth.mjs';
import { rest, SUPABASE_ANON_KEY, v2 } from './mockup-shared.mjs';

async function saveRow(token, userId, fields, restFn) {
  const row = Object.assign({
    id: userId,
    user_id: userId,
    updated_at: new Date().toISOString()
  }, fields);
  return restFn('/rest/v1/app_settings?on_conflict=id', {
    method: 'POST',
    token: token,
    apikey: SUPABASE_ANON_KEY,
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify(row)
  });
}

async function handlePost(request, deps) {
  const authFn = (deps && deps.requireUser) || requireUser;
  const restFn = (deps && deps.rest) || rest;
  const auth = await authFn(request);
  if (!auth.user) return auth.response;
  let body = {};
  try { body = await request.json(); } catch (error) { return json(400, { error: 'JSON body required' }); }
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'webhook_url') || Object.prototype.hasOwnProperty.call(body, 'webhookUrl')) {
    const raw = body.webhook_url != null ? body.webhook_url : body.webhookUrl;
    const text = String(raw || '').trim();
    if (!text) fields.mockup_webhook_url = null;
    else {
      const url = v2.mockupHttpsUrl(text);
      if (!url) return json(400, { error: 'Use a full https address' });
      fields.mockup_webhook_url = url;
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'grok_referral_url') || Object.prototype.hasOwnProperty.call(body, 'grokReferralUrl')) {
    if (!v2.isMockupOwner(auth.user.id)) return json(403, { error: 'Only Steve can change that link' });
    const raw = body.grok_referral_url != null ? body.grok_referral_url : body.grokReferralUrl;
    const text = String(raw || '').trim();
    if (!text) fields.grok_referral_url = null;
    else {
      const url = v2.mockupHttpsUrl(text);
      if (!url) return json(400, { error: 'Use a full https address' });
      fields.grok_referral_url = url;
    }
  }
  if (!Object.keys(fields).length) return json(400, { error: 'Nothing to save' });
  const saved = await saveRow(auth.token, auth.user.id, fields, restFn);
  const message = saved && saved.data && saved.data.message ? String(saved.data.message) : '';
  if (!saved.ok && /mockup_webhook_url|grok_referral_url/i.test(message)) {
    return json(200, { error: 'Run the mockup bot migration, then save again.' });
  }
  if (!saved.ok) return json(502, { error: 'Could not save' });
  return json(200, { saved: true });
}

export async function POST(request) {
  return handlePost(request);
}

export { handlePost };

export default {
  async fetch(request) {
    if (!request || request.method !== 'POST') return json(405, { error: 'POST only' }, { Allow: 'POST' });
    return handlePost(request);
  }
};
