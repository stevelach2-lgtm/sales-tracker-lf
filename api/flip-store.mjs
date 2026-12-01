// Photos and notification rows. The service role stays on the server.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './_auth.mjs';

const BUCKET = 'flip-photos';

function envOf(deps) {
  return (deps && deps.env) || process.env;
}

export function createStore(deps) {
  const fetchFn = (deps && deps.fetch) || fetch;
  const env = envOf(deps);
  const base = (env.SUPABASE_URL || SUPABASE_URL).replace(/\/$/, '');
  const anon = env.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY;

  function serviceKey() {
    return (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  }

  async function rest(path, options) {
    const key = serviceKey();
    if (!key) {
      const error = new Error('storage-not-configured');
      error.code = 'storage-not-configured';
      throw error;
    }
    const response = await fetchFn(base + path, {
      method: options.method || 'GET',
      headers: Object.assign({
        Authorization: 'Bearer ' + key,
        apikey: key
      }, options.headers || {}),
      body: options.body
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (error) { data = text; }
    }
    return { ok: response.ok, status: response.status, data };
  }

  async function ensureBucket() {
    const existing = await rest('/storage/v1/bucket/' + BUCKET, {});
    if (existing.ok) return;
    await rest('/storage/v1/bucket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: 5242880 })
    });
  }

  async function uploadPhoto(bytes, contentType, sku) {
    await ensureBucket();
    const ext = contentType === 'image/png' ? 'png' : 'jpg';
    const safeSku = String(sku || 'new').replace(/[^A-Za-z0-9-]+/g, '') || 'new';
    const path = safeSku + '/' + Date.now() + '.' + ext;
    const saved = await rest('/storage/v1/object/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/'), {
      method: 'POST',
      headers: { 'Content-Type': contentType, 'x-upsert': 'true' },
      body: bytes
    });
    if (!saved.ok) {
      const error = new Error('photo-failed');
      error.code = 'photo-failed';
      throw error;
    }
    return BUCKET + '/' + path;
  }

  async function signPhoto(stored) {
    const path = String(stored || '');
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    if (!serviceKey()) return '';
    const objectPath = path.replace(/^flip-photos\//, '');
    const signed = await rest('/storage/v1/object/sign/' + BUCKET + '/' + objectPath.split('/').map(encodeURIComponent).join('/'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 3600 })
    });
    if (!signed.ok || !signed.data) return '';
    const url = signed.data.signedURL || signed.data.signedUrl || '';
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    return base + '/storage/v1' + url;
  }

  async function firstName(user, token) {
    const response = await fetchFn(base + '/rest/v1/profiles?id=eq.' + encodeURIComponent(user.id) + '&select=first_name', {
      headers: { Authorization: 'Bearer ' + token, apikey: anon, Accept: 'application/json' }
    });
    if (!response.ok) return '';
    const rows = await response.json().catch(() => []);
    return rows && rows[0] ? rows[0].first_name || '' : '';
  }

  async function saveSubscription(row) {
    const saved = await rest('/rest/v1/flip_push_subscriptions?on_conflict=endpoint', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(row)
    });
    if (!saved.ok) {
      const error = new Error('subscribe-failed');
      error.code = 'subscribe-failed';
      throw error;
    }
    return Array.isArray(saved.data) ? saved.data[0] : saved.data;
  }

  async function updateToggles(userId, toggles) {
    const saved = await rest('/rest/v1/flip_push_subscriptions?user_id=eq.' + encodeURIComponent(userId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(Object.assign({ updated_at: new Date().toISOString() }, toggles))
    });
    return saved.ok ? (saved.data || []) : [];
  }

  async function togglesFor(userId) {
    const response = await rest('/rest/v1/flip_push_subscriptions?user_id=eq.' + encodeURIComponent(userId) + '&select=deals_enabled,list_by_enabled&limit=1', {});
    const row = response.ok && Array.isArray(response.data) ? response.data[0] : null;
    if (!row) return null;
    return { dealsEnabled: row.deals_enabled !== false, listByEnabled: row.list_by_enabled !== false };
  }

  async function listSubscriptions() {
    const response = await rest('/rest/v1/flip_push_subscriptions?select=id,user_id,endpoint,p256dh,auth,deals_enabled,list_by_enabled', {});
    return response.ok && Array.isArray(response.data) ? response.data : [];
  }

  async function deleteSubscription(endpoint) {
    await rest('/rest/v1/flip_push_subscriptions?endpoint=eq.' + encodeURIComponent(endpoint), { method: 'DELETE' });
  }

  async function sentKeys(today) {
    const deals = await rest('/rest/v1/flip_push_sent?or=(kind.eq.deal,kind.eq.meta)&select=kind,dedupe_key', {});
    const lists = await rest('/rest/v1/flip_push_sent?kind=eq.listby&dedupe_key=like.*:' + today + '&select=dedupe_key', {});
    const keys = [];
    let seeded = false;
    for (const row of (deals.ok && Array.isArray(deals.data) ? deals.data : [])) {
      if (row.kind === 'meta' && row.dedupe_key === 'deals-seeded') seeded = true;
      if (row.kind === 'deal') keys.push(row.dedupe_key);
    }
    for (const row of (lists.ok && Array.isArray(lists.data) ? lists.data : [])) {
      if (row.dedupe_key) keys.push(row.dedupe_key);
    }
    return { keys, seeded };
  }

  async function markSent(rows) {
    if (!rows.length) return;
    await rest('/rest/v1/flip_push_sent?on_conflict=kind,dedupe_key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(rows)
    });
  }

  return {
    configured: () => !!serviceKey(),
    uploadPhoto,
    signPhoto,
    firstName,
    saveSubscription,
    updateToggles,
    togglesFor,
    listSubscriptions,
    deleteSubscription,
    sentKeys,
    markSent
  };
}
