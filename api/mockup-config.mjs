// GET /api/mockup-config
// Login required. Tells the phone whether Night mockup can run.
// Returns the signed-in rep's own webhook and upload key, never another
// rep's key, and never the shared owner secret or the service role key.
// Does not return another rep's webhook, upload key, or the Grok referral link.

import { json, requireUser } from './_auth.mjs';
import { rest, SUPABASE_ANON_KEY, v2 } from './mockup-shared.mjs';

function ownerEnvConfigured() {
  return !!(process.env.MOCKUP_WEBHOOK_URL || '').trim();
}

async function ownSettings(token, userId) {
  const res = await rest('/rest/v1/app_settings?user_id=eq.' + userId + '&select=mockup_webhook_url,mockup_upload_key,grok_referral_url', {
    token: token,
    apikey: SUPABASE_ANON_KEY
  });
  const message = res && res.data && res.data.message ? String(res.data.message) : '';
  if (!res.ok && /mockup_webhook_url|mockup_upload_key|grok_referral_url/i.test(message)) {
    return { row: null, columnsMissing: true };
  }
  const row = res.ok && Array.isArray(res.data) ? res.data[0] : null;
  return { row: row, columnsMissing: false };
}

async function handleGet(request) {
  const auth = await requireUser(request);
  if (!auth.user) return auth.response;
  const owner = v2.isMockupOwner(auth.user.id);
  const settings = await ownSettings(auth.token, auth.user.id);
  const ownWebhook = settings.row && settings.row.mockup_webhook_url ? String(settings.row.mockup_webhook_url) : '';
  const uploadKey = settings.row && settings.row.mockup_upload_key ? String(settings.row.mockup_upload_key) : '';
  const needsOwnBot = !owner && !v2.mockupWebhookUrlOk(ownWebhook);
  return json(200, {
    webhookConfigured: owner ? ownerEnvConfigured() : v2.mockupWebhookUrlOk(ownWebhook),
    needsOwnBot: needsOwnBot,
    isOwner: owner,
    ownWebhook: v2.mockupWebhookUrlOk(ownWebhook) ? v2.mockupHttpsUrl(ownWebhook) : '',
    uploadKey: uploadKey,
    grokReferralUrl: ''
  });
}

export async function GET(request) {
  return handleGet(request);
}

export default {
  async fetch(request) {
    if (!request || request.method !== 'GET') return json(405, { error: 'GET only' }, { Allow: 'GET' });
    return handleGet(request);
  }
};
