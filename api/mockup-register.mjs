// POST /api/mockup-register
// A rep's own bot saves its webhook URL after it creates the routine.
// Authorization: Bearer <that rep's upload key>
// Body: { "webhook_url": "https://..." }
// The shared owner secret is rejected, so Steve's env webhook is never written here.
// The key's user is the only row updated. A user id in the body is ignored.
// If the webhook column is not in the database yet, this returns 503 and writes nothing.

import { json, serviceKey, rest, v2, clientIp, mockupAuthLimited, noteMockupAuthFailure, resolveMockupCaller } from './mockup-shared.mjs';

function errorMessage(saved) {
  if (!saved || !saved.data) return '';
  if (typeof saved.data === 'string') return saved.data;
  return saved.data.message ? String(saved.data.message) : '';
}

function columnMissing(saved) {
  return /mockup_webhook_url/i.test(errorMessage(saved));
}

async function handlePost(request, deps) {
  const restFn = (deps && deps.rest) || rest;
  if (!serviceKey()) return json(503, { error: 'Not set up yet' });
  const ip = clientIp(request);
  if (mockupAuthLimited(ip)) return json(429, { error: 'Too many tries' });
  const caller = await resolveMockupCaller(request, restFn);
  if (!caller) {
    noteMockupAuthFailure(ip);
    return json(401, { error: 'Unauthorized' });
  }
  if (caller.kind !== 'user' || !caller.userId) return json(403, { error: 'Not allowed' });
  let body = {};
  try { body = await request.json(); } catch (error) { return json(400, { error: 'JSON body required' }); }
  const raw = body.webhook_url != null ? body.webhook_url : body.webhookUrl;
  const url = v2.mockupHttpsUrl(raw);
  if (!url) return json(400, { error: 'Use a full https address' });

  const key = serviceKey();
  const now = new Date().toISOString();
  const patch = await restFn('/rest/v1/app_settings?user_id=eq.' + encodeURIComponent(caller.userId), {
    method: 'PATCH',
    token: key,
    apikey: key,
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ mockup_webhook_url: url, updated_at: now })
  });
  if (columnMissing(patch)) return json(503, { error: 'Run the mockup bot migration, then try again.' });
  if (patch.ok && Array.isArray(patch.data) && patch.data.length) {
    return json(200, { saved: true });
  }
  if (!patch.ok) return json(502, { error: 'Could not save the webhook' });

  const inserted = await restFn('/rest/v1/app_settings?on_conflict=id', {
    method: 'POST',
    token: key,
    apikey: key,
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify({
      id: caller.userId,
      user_id: caller.userId,
      mockup_webhook_url: url,
      updated_at: now
    })
  });
  if (columnMissing(inserted)) return json(503, { error: 'Run the mockup bot migration, then try again.' });
  if (!inserted.ok) return json(502, { error: 'Could not save the webhook' });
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
