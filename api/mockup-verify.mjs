// POST /api/mockup-verify
// A rep's own bot checks a job without a database login.
// Authorization: Bearer <that rep's upload key>
// Body: { lead_id, request_id }
// ok only when the request belongs to that key's user and lead, is still open,
// and was created within 15 minutes.
// The shared owner secret is accepted only for the owner's own requests.

import { json, isUuid, serviceKey, rest, v2, clientIp, mockupAuthLimited, noteMockupAuthFailure, resolveMockupCaller } from './mockup-shared.mjs';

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
  let body = {};
  try { body = await request.json(); } catch (error) { return json(400, { error: 'JSON body required' }); }
  const leadId = body.lead_id || body.leadId;
  const requestId = body.request_id || body.requestId;
  if (!isUuid(leadId) || !isUuid(requestId)) return json(400, { error: 'lead_id and request_id are required' });

  const key = serviceKey();
  const found = await restFn('/rest/v1/mockup_requests?request_id=eq.' + requestId + '&select=request_id,lead_id,user_id,status,created_at', {
    token: key,
    apikey: key
  });
  const row = found.ok && Array.isArray(found.data) ? found.data[0] : null;
  const allowedUser = caller.kind === 'owner' ? v2.MOCKUP_OWNER_USER_ID : caller.userId;
  const decision = v2.mockupVerifyDecision({
    authOk: true,
    userId: allowedUser,
    leadId: leadId,
    request: row,
    now: new Date()
  });
  if (!decision.ok) return json(decision.http, { ok: false, error: decision.error });
  return json(200, { ok: true });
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
