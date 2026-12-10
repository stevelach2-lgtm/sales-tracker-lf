// POST /api/mockup-upload
// Shared secret (MOCKUP_UPLOAD_SECRET), not a user login.
// See api/mockup-shared.mjs for the JSON body.
// Stores the after image in the private mockups bucket and sets the lead status.
// Needs SUPABASE_SERVICE_ROLE_KEY. If that or the secret is missing, responds
// 503 with a plain message instead of writing anything.

import { json, isUuid, serviceKey, rest, v2, clientIp, mockupAuthLimited, noteMockupAuthFailure, resolveMockupCaller } from './mockup-shared.mjs';

function cleanStatus(value) {
  if (value == null || String(value).trim() === '') return '';
  return String(value).trim();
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
  let body = {};
  try { body = await request.json(); } catch (error) { return json(400, { error: 'JSON body required' }); }
  const leadId = body.lead_id || body.leadId;
  const status = cleanStatus(body.status);
  const decision = v2.applyMockupUpload({
    secretOk: true,
    leadId: isUuid(leadId) ? leadId : '',
    status: status,
    hasImage: !!(body.image_base64 || body.imageBase64),
    error: body.error || body.reason || ''
  });
  if (decision.http !== 200) return json(decision.http, { error: decision.error });
  const imageB64 = body.image_base64 || body.imageBase64 || '';
  const teamB64 = body.team_image_base64 || body.teamImageBase64 || '';
  if (decision.status === 'ready' && (v2.mockupImageTooLarge(imageB64) || v2.mockupImageTooLarge(teamB64))) {
    return json(413, { error: 'Image must be under 3 MB' });
  }

  const key = serviceKey();
  const leadRes = await restFn('/rest/v1/leads?id=eq.' + leadId + '&select=id,user_id,mockup_status', {
    token: key,
    apikey: key
  });
  const lead = Array.isArray(leadRes.data) ? leadRes.data[0] : null;
  if (!leadRes.ok || !lead || !lead.user_id) return json(404, { error: 'Lead not found' });
  if (caller.kind === 'owner' && !v2.isMockupOwner(lead.user_id)) return json(403, { error: 'Not allowed' });
  if (caller.kind === 'user' && lead.user_id !== caller.userId) return json(403, { error: 'Not allowed' });
  const requestIdEarly = body.request_id || body.requestId;
  if (caller.kind === 'user') {
    if (!isUuid(requestIdEarly)) return json(400, { error: 'request_id is required' });
    const requestRes = await restFn('/rest/v1/mockup_requests?request_id=eq.' + requestIdEarly + '&select=request_id,lead_id,user_id,status', {
      token: key,
      apikey: key
    });
    const requestRow = requestRes.ok && Array.isArray(requestRes.data) ? requestRes.data[0] : null;
    if (!requestRow || requestRow.user_id !== caller.userId || requestRow.lead_id !== leadId) {
      return json(403, { error: 'Not allowed' });
    }
  }

  const variant = v2.mockupVariantKey(body.variant || body.image_variant);
  const primaryPng = body.content_type === 'image/png';
  const teamPng = (body.team_content_type || body.teamContentType) === 'image/png' || (variant === 'team' && !teamB64 && primaryPng);
  const plan = v2.planMockupStore({
    userId: lead.user_id,
    leadId: leadId,
    status: decision.status,
    variant: variant,
    error: decision.error,
    hasWarmImage: decision.status === 'ready' && !!imageB64 && !(variant === 'team' && !teamB64),
    hasTeamImage: decision.status === 'ready' && (!!teamB64 || (variant === 'team' && !!imageB64)),
    warmExt: primaryPng ? 'png' : 'jpg',
    teamExt: teamPng ? 'png' : 'jpg',
    warmAlreadyReady: lead.mockup_status === 'ready'
  });

  async function storeOne(path, b64, contentType) {
    let bytes;
    try {
      bytes = Buffer.from(String(b64), 'base64');
    } catch (error) {
      return { ok: false, status: 400, error: 'image_base64 is not valid' };
    }
    if (!bytes.length || bytes.length > v2.MOCKUP_IMAGE_MAX_BYTES) {
      return { ok: false, status: 413, error: 'Image must be under 3 MB' };
    }
    const upload = await restFn('/storage/v1/object/mockups/' + path.split('/').map(encodeURIComponent).join('/'), {
      method: 'POST',
      token: key,
      apikey: key,
      headers: { 'Content-Type': contentType, 'x-upsert': 'true' },
      body: bytes
    });
    if (!upload.ok) return { ok: false, status: 502, error: 'Could not store the image' };
    return { ok: true };
  }

  if (plan.paths.warm) {
    const stored = await storeOne(plan.paths.warm, imageB64, primaryPng ? 'image/png' : 'image/jpeg');
    if (!stored.ok) return json(stored.status, { error: stored.error });
  }
  if (plan.paths.team) {
    const teamBytes = teamB64 || (variant === 'team' ? imageB64 : '');
    const stored = await storeOne(plan.paths.team, teamBytes, teamPng ? 'image/png' : 'image/jpeg');
    if (!stored.ok) return json(stored.status, { error: stored.error });
  }

  const now = new Date().toISOString();
  let leadPatch = plan.leadPatch;
  let teamColumn = true;
  if (leadPatch && Object.keys(leadPatch).length) {
    let saved = await restFn('/rest/v1/leads?id=eq.' + leadId, {
      method: 'PATCH',
      token: key,
      apikey: key,
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(leadPatch)
    });
    const savedMsg = saved && saved.data && saved.data.message ? String(saved.data.message) : '';
    if (!saved.ok && leadPatch.mockup_team_after_path && /mockup_team_after_path/i.test(savedMsg)) {
      teamColumn = false;
      const retryPatch = Object.assign({}, leadPatch);
      delete retryPatch.mockup_team_after_path;
      if (Object.keys(retryPatch).length) {
        saved = await restFn('/rest/v1/leads?id=eq.' + leadId, {
          method: 'PATCH',
          token: key,
          apikey: key,
          headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify(retryPatch)
        });
        if (!saved.ok) return json(502, { error: 'Could not update the lead' });
      }
    } else if (!saved.ok) {
      return json(502, { error: 'Could not update the lead' });
    }
  }

  const requestId = body.request_id || body.requestId;
  if (isUuid(requestId) && plan.requestPatch) {
    const requestPatch = Object.assign({}, plan.requestPatch);
    if (requestPatch.status === 'in_progress') requestPatch.started_at = now;
    if (requestPatch.status === 'ready') requestPatch.ready_at = now;
    await restFn('/rest/v1/mockup_requests?id=eq.' + requestId, {
      method: 'PATCH',
      token: key,
      apikey: key,
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(requestPatch)
    });
  }

  const statusOut = leadPatch.mockup_status || (lead.mockup_status === 'ready' ? 'ready' : decision.status);
  return json(200, {
    status: statusOut,
    path: plan.paths.warm || null,
    teamPath: teamColumn ? plan.paths.team : null,
    teamColumn: teamColumn
  });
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
