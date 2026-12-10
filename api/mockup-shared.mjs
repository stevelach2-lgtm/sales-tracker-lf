// Night mockup contract shared by the notify and upload functions.
// The warm white image uses v2.MOCKUP_STYLE (dusk sky, pinpoint LEDs about
// every 12 inches underneath the soffit only, shingles stay dark, no vertical
// runs, medium brightness, and a flood of light that fills each gable and washes the walls).
// A chosen team adds a second variant with the same look and that team's colors.
// "No team given" sends only the warm white variant.
//
// Bob's webhook receives POST application/json.
// Sender key: Authorization: Bearer $MOCKUP_WEBHOOK_KEY
//   (header name is WEBHOOK_SENDER_HEADER, one constant).
// Signature: HMAC-SHA256 of (timestamp + "." + rawBody), key MOCKUP_UPLOAD_SECRET.
// Headers:
//   X-Mockup-Signature: hex digest
//   X-Mockup-Timestamp: unix milliseconds, the same timestamp inside the JSON
// Bob verifies that string against the raw body (do not re-stringify JSON)
// and rejects a timestamp more than 5 minutes off.
// Before generating, Bob checks mockup_requests for request_id + lead_id,
// status = 'requested', and created_at within 15 minutes.
//
// {
//   "lead_id": "uuid",
//   "request_id": "uuid",
//   "photo_url": "https://...signed, about 2 hours",
//   "style": { "color": "warm-white", "notes": "<MOCKUP_STYLE>", "...": "dusk, spacing, brightness" },
//   "team": null or { "name": "Philadelphia Eagles", "colors": ["midnight green", "white", "silver"], "pattern": "..." },
//   "variants": [
//     { "key": "warm", "style": { } },
//     { "key": "team", "style": { } }
//   ]
// }
// variants has only the warm entry when no team was given.
//
// Bob calls back POST /api/mockup-upload with header Authorization: Bearer $MOCKUP_UPLOAD_SECRET
// (or X-Mockup-Secret). The image stays in the JSON body and must decode to 3 MB or less
// (Vercel drops larger function bodies before this code runs). 413 if it is over.
// Unknown status is 400. Body:
// {
//   "lead_id": "uuid",
//   "request_id": "uuid, optional",
//   "status": "in_progress" | "ready" | "failed",
//   "error": "reason, required when status is failed",
//   "image_base64": "required when status is ready",
//   "content_type": "image/jpeg" | "image/png",
//   "variant": "warm (default) or team",
//   "team_image_base64": "optional second image on the same ready call"
// }
// variant "team" stores after-team.jpg and does not replace the warm white file.
// A ready call without variant still stores the warm white after.jpg.

import { createRequire } from 'module';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { SUPABASE_URL, SUPABASE_ANON_KEY, json } from './_auth.mjs';

const require = createRequire(import.meta.url);
const v2 = require('../lib/v2-logic.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Grok Bot webhook routine sender key. Change this one name if Bob's panel uses another header.
const WEBHOOK_SENDER_HEADER = 'Authorization';

function isUuid(value) {
  return UUID.test(String(value || ''));
}

function presentedMockupSecret(request) {
  if (!request || !request.headers) return '';
  return String(request.headers.get('x-mockup-secret')
    || (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')).trim();
}

function secretsEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function secretOk(request) {
  const expected = process.env.MOCKUP_UPLOAD_SECRET || '';
  if (!expected) return false;
  return secretsEqual(presentedMockupSecret(request), expected);
}

function hashMockupKey(value) {
  const text = String(value || '');
  if (!text) return '';
  return createHash('sha256').update(text).digest('hex');
}

function newMockupKey() {
  return randomBytes(32).toString('base64url');
}

function clientIp(request) {
  const forwarded = request && request.headers && request.headers.get('x-forwarded-for');
  if (forwarded) return String(forwarded).split(',')[0].trim() || 'unknown';
  return 'unknown';
}

const mockupAuthFailures = new Map();
const MOCKUP_AUTH_WINDOW_MS = 5 * 60 * 1000;
const MOCKUP_AUTH_LIMIT = 30;

function mockupAuthLimited(ip, now) {
  const clock = now || Date.now();
  const list = (mockupAuthFailures.get(ip) || []).filter(function (stamp) { return clock - stamp < MOCKUP_AUTH_WINDOW_MS; });
  mockupAuthFailures.set(ip, list);
  return list.length >= MOCKUP_AUTH_LIMIT;
}

function noteMockupAuthFailure(ip, now) {
  const clock = now || Date.now();
  const list = (mockupAuthFailures.get(ip) || []).filter(function (stamp) { return clock - stamp < MOCKUP_AUTH_WINDOW_MS; });
  list.push(clock);
  mockupAuthFailures.set(ip, list);
  return list.length >= MOCKUP_AUTH_LIMIT;
}

function resetMockupAuthFailures() {
  mockupAuthFailures.clear();
}

async function resolveMockupCaller(request, restFn) {
  if (secretOk(request)) return { kind: 'owner', userId: v2.MOCKUP_OWNER_USER_ID };
  const hash = hashMockupKey(presentedMockupSecret(request));
  if (!hash || !restFn || !serviceKey()) return null;
  const found = await restFn('/rest/v1/app_settings?mockup_key_hash=eq.' + encodeURIComponent(hash) + '&select=user_id,mockup_key_hash', {
    token: serviceKey(),
    apikey: serviceKey()
  });
  const row = found && found.ok && Array.isArray(found.data) ? found.data[0] : null;
  if (!row || !row.user_id || !secretsEqual(row.mockup_key_hash, hash)) return null;
  return { kind: 'user', userId: row.user_id };
}

function warmStylePayload() {
  return {
    sky: 'dusk',
    sky_detail: 'rich deep blue to purple twilight with a faint warm glow at the horizon, not full dark night',
    color: 'warm-white',
    kelvin: '2700-3000K',
    lights: 'individual pinpoint LEDs',
    spacing: 'about every 12 inches, only along horizontal eaves and soffits and sloped gable rakes',
    brightness: 'medium',
    wash: 'The light floods the house: each gable triangle under a lit rake is filled with glow, and the walls under each lit eave are washed brightly several feet down (roughly a third to half of the story), brightest right under the lights and fading smoothly downward, so the whole front of the house is clearly lit up',
    bloom: 'LED dots stay crisp and visible along the edges, without huge starbursts',
    keep: 'the exact same house, angle, framing, materials, and landscaping',
    never: 'vertical lights, straight up or down the house, corners, corner boards, wall edges, columns, window or door trim, a continuous strip, people, text, logos, or a date stamp',
    notes: v2.MOCKUP_STYLE
  };
}

function stylePayload(team) {
  var warm = warmStylePayload();
  if (!team) return warm;
  var resolved = team.skip === false && team.notes ? team : v2.resolveMockupTeam(team.teamId != null || team.useRequested ? team : { requested: team.name || team.requested || team, other: team.other, stored: team.stored });
  if (!resolved || resolved.skip) return warm;
  return {
    sky: warm.sky,
    sky_detail: warm.sky_detail,
    color: resolved.colors && resolved.colors.length ? resolved.colors.join(', ') : resolved.name,
    lights: warm.lights,
    spacing: warm.spacing,
    brightness: warm.brightness,
    wash: 'The light floods the house: each gable triangle under a lit rake is filled with glow, and the walls under each lit eave are washed brightly several feet down (roughly a third to half of the story), brightest right under the lights and fading smoothly downward. The flood wash takes a tint of the team colors',
    bloom: warm.bloom,
    keep: warm.keep,
    never: warm.never,
    team: resolved.name,
    pattern: resolved.pattern,
    notes: resolved.notes
  };
}

function mockupJobVariants(team) {
  var resolved = null;
  if (team && team.skip === false) resolved = team;
  else if (team && team.skip !== true) resolved = v2.resolveMockupTeam(team);
  if (resolved && resolved.skip) resolved = null;
  var variants = [{ key: 'warm', style: stylePayload(null) }];
  if (resolved) variants.push({ key: 'team', style: stylePayload(resolved) });
  return { team: resolved, variants: variants };
}

function signMockupBody(rawBody, secret, nowMs) {
  const timestamp = String(nowMs == null ? Date.now() : nowMs);
  const signedText = timestamp + '.' + String(rawBody);
  const signature = createHmac('sha256', String(secret || '')).update(signedText).digest('hex');
  return {
    timestamp: timestamp,
    signature: signature,
    headers: {
      'X-Mockup-Signature': signature,
      'X-Mockup-Timestamp': timestamp
    }
  };
}

function webhookSenderHeaders(key) {
  const headers = {};
  headers[WEBHOOK_SENDER_HEADER] = 'Bearer ' + String(key || '').trim();
  return headers;
}

function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

async function rest(path, options) {
  const headers = Object.assign({
    Accept: 'application/json',
    apikey: options.apikey,
    Authorization: 'Bearer ' + options.token
  }, options.headers || {});
  const response = await fetch(SUPABASE_URL.replace(/\/$/, '') + path, {
    method: options.method || 'GET',
    headers: headers,
    body: options.body
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch (error) { data = text; }
  }
  return { ok: response.ok, status: response.status, data: data };
}

export {
  v2, json, isUuid, secretOk, presentedMockupSecret, secretsEqual, hashMockupKey, newMockupKey,
  clientIp, mockupAuthLimited, noteMockupAuthFailure, resetMockupAuthFailures, resolveMockupCaller,
  stylePayload, mockupJobVariants, signMockupBody, webhookSenderHeaders,
  WEBHOOK_SENDER_HEADER, serviceKey, rest, SUPABASE_URL, SUPABASE_ANON_KEY
};
