// POST /api/mockup-key
// Login required. Makes a new upload key for the signed-in rep and stores
// the key on their own settings row plus a hash for later checks.
// Returns the key only to that rep.

import { json, requireUser } from './_auth.mjs';
import { rest, SUPABASE_ANON_KEY, newMockupKey, hashMockupKey } from './mockup-shared.mjs';

async function saveKey(token, userId, uploadKey) {
  return rest('/rest/v1/app_settings?on_conflict=id', {
    method: 'POST',
    token: token,
    apikey: SUPABASE_ANON_KEY,
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify({
      id: userId,
      user_id: userId,
      mockup_upload_key: uploadKey,
      mockup_key_hash: hashMockupKey(uploadKey),
      updated_at: new Date().toISOString()
    })
  });
}

async function handlePost(request) {
  const auth = await requireUser(request);
  if (!auth.user) return auth.response;
  const uploadKey = newMockupKey();
  const saved = await saveKey(auth.token, auth.user.id, uploadKey);
  const message = saved && saved.data && saved.data.message ? String(saved.data.message) : '';
  if (!saved.ok && /mockup_upload_key|mockup_key_hash/i.test(message)) {
    return json(200, { error: 'Run the mockup bot migration, then generate the key again.' });
  }
  if (!saved.ok) return json(502, { error: 'Could not save the key' });
  return json(200, { upload_key: uploadKey });
}

export async function POST(request) {
  return handlePost(request);
}

export default {
  async fetch(request) {
    if (!request || request.method !== 'POST') return json(405, { error: 'POST only' }, { Allow: 'POST' });
    return handlePost(request);
  }
};
