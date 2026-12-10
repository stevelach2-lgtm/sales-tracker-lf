const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const v2 = require('../lib/v2-logic.js');

test('warm white prompt is the approved dusk look', () => {
  const style = v2.MOCKUP_STYLE;
  assert.match(style, /rich deep-blue to purple twilight/);
  assert.match(style, /faint warm glow at the horizon/);
  assert.match(style, /not full dark night/);
  assert.match(style, /about every 12 inches/);
  assert.match(style, /underneath the soffit/);
  assert.match(style, /Shingles stay dark/);
  assert.match(style, /Lights only under the soffit along the horizontal eaves around the house/);
  assert.match(style, /No vertical runs/);
  assert.match(style, /No vertical lights/);
  assert.match(style, /Never straight up or down the house/);
  assert.match(style, /no corners, corner boards, wall edges, columns, or window or door trim/);
  assert.match(style, /warm white, about 2700-3000K/);
  assert.match(style, /Brightness: medium/);
  assert.match(style, /LED dots stay crisp and visible along the edges/);
  assert.match(style, /The light floods the house/);
  assert.match(style, /each gable triangle under a lit rake is filled with glow/);
  assert.match(style, /roughly a third to half of the story/);
  assert.match(style, /fading smoothly downward/);
  assert.match(style, /without huge starbursts/);
  assert.equal(style.includes('1-2 feet'), false);
  assert.equal(style.includes('2-3 feet'), false);
  assert.match(style, /exact same house/);
  assert.match(style, /No people, no text, no logos/);
  assert.match(style, /Remove any date stamp/);
  assert.equal(style.toLowerCase().includes('teal'), false);
  assert.match(v2.mockupLookSummary(), /Dusk sky, warm white pinpoint lights/);
});

test('no team given skips the second image, including the default and other blanks', () => {
  ['', null, 'No team given', 'none', 'No team'].forEach(value => {
    const choice = v2.resolveMockupTeam({ requested: value, stored: 'Philadelphia Eagles' });
    assert.equal(choice.skip, true, String(value));
    assert.equal(v2.mockupVariants(choice).length, 1);
    assert.equal(v2.mockupVariants(choice)[0].key, 'warm');
  });
  const kept = v2.resolveMockupTeam({ stored: 'Philadelphia Eagles' });
  assert.equal(kept.id, 'eagles');
  const omitted = v2.resolveMockupTeam({ requested: undefined, stored: 'philly eagles' });
  assert.equal(omitted.id, 'eagles');
  const explicit = v2.resolveMockupTeam({ useRequested: true, requested: null, stored: 'Philadelphia Eagles' });
  assert.equal(explicit.skip, true);
  const dropdown = v2.resolveMockupTeam({ teamId: '', other: 'Eagles' });
  assert.equal(dropdown.skip, true);
  const blankOther = v2.resolveMockupTeam({ teamId: 'other', other: '   ' });
  assert.equal(blankOther.skip, true);
});

test('Eagles uses midnight green, white, and silver on the same dusk mockup', () => {
  const choice = v2.resolveMockupTeam({ teamId: 'eagles' });
  assert.equal(choice.skip, false);
  assert.equal(choice.name, 'Philadelphia Eagles');
  assert.deepEqual(choice.colors, ['midnight green', 'white', 'silver']);
  assert.match(choice.pattern, /midnight green alternating with white and silver/);
  assert.match(choice.notes, /Same dusk mockup as the warm white picture/);
  assert.match(choice.notes, /Brightness: medium/);
  assert.match(choice.notes, /Never straight up or down the house/);
  assert.match(choice.notes, /The light floods the house/);
  assert.match(choice.notes, /roughly a third to half of the story/);
  assert.match(choice.notes, /The flood wash takes a tint of the team colors/);
  assert.equal(choice.notes.includes('1-2 feet'), false);
  assert.equal(choice.notes.includes('2-3 feet'), false);
  assert.match(choice.notes, /not full dark night/);
  assert.match(choice.notes, /Remove any date stamp/);
  assert.equal(choice.notes.toLowerCase().includes('teal'), false);
  const byName = v2.resolveMockupTeam({ requested: 'Philadelphia Eagles' });
  assert.equal(byName.id, 'eagles');
  const byAlias = v2.resolveMockupTeam({ stored: 'philly eagles' });
  assert.equal(byAlias.id, 'eagles');
  const variants = v2.mockupVariants(choice);
  assert.equal(variants.length, 2);
  assert.equal(variants[0].key, 'warm');
  assert.match(variants[0].notes, /warm white, about 2700-3000K/);
  assert.equal(variants[1].key, 'team');
  assert.match(variants[1].notes, /midnight green alternating with white and silver/);
  assert.equal(v2.MOCKUP_TEAMS[0].id, 'eagles');
  assert.equal(v2.MOCKUP_TEAMS.slice(0, 5).map(team => team.id).join(','), 'eagles,phillies,sixers,flyers,union');
});

test('other free text is kept and a known name typed as other still uses that palette', () => {
  const custom = v2.resolveMockupTeam({ teamId: 'other', other: '  South Jersey Storm  ' });
  assert.equal(custom.skip, false);
  assert.equal(custom.id, 'other');
  assert.equal(custom.name, 'South Jersey Storm');
  assert.match(custom.notes, /South Jersey Storm/);
  assert.match(custom.notes, /Brightness: medium/);
  const typed = v2.resolveMockupTeam({ teamId: 'other', other: 'Flyers' });
  assert.equal(typed.id, 'flyers');
  assert.deepEqual(typed.colors, ['orange', 'black', 'white']);
});

test('the night mockup switch hides generation and texting when off, and restores them when on', () => {
  const off = v2.mockupFeatureState({ settingOn: false, webhookConfigured: true });
  assert.equal(off.visible, false);
  assert.equal(off.canGenerate, false);
  assert.equal(off.canText, false);
  assert.equal(off.buttonLabel, '');
  const blocked = v2.mockupRequestDecision({ enabled: false, webhookConfigured: true, hasPhoto: true, webhookOk: true });
  assert.equal(blocked.disabled, true);
  assert.equal(blocked.callWebhook, false);
  assert.equal(blocked.status, null);

  const on = v2.mockupFeatureState({ settingOn: true, webhookConfigured: true });
  assert.equal(on.visible, true);
  assert.equal(on.canGenerate, true);
  assert.equal(on.canText, true);
  assert.equal(on.buttonLabel, 'Night mockup');
  const ready = v2.mockupRequestDecision({ enabled: true, webhookConfigured: true, hasPhoto: true, webhookOk: true });
  assert.equal(ready.status, 'requested');

  const missing = v2.mockupFeatureState({ settingOn: true, webhookConfigured: false });
  assert.equal(missing.visible, true);
  assert.equal(missing.canGenerate, false);
  assert.equal(missing.buttonLabel, 'Not set up yet');
  assert.equal(missing.canText, true);
});

test('team image is stored beside the warm white image and does not replace it', () => {
  const both = v2.planMockupStore({
    userId: 'user',
    leadId: 'lead',
    status: 'ready',
    variant: 'warm',
    hasWarmImage: true,
    hasTeamImage: true,
    warmAlreadyReady: false
  });
  assert.equal(both.paths.warm, 'user/lead/after.jpg');
  assert.equal(both.paths.team, 'user/lead/after-team.jpg');
  assert.equal(both.leadPatch.mockup_status, 'ready');
  assert.equal(both.leadPatch.mockup_after_path, 'user/lead/after.jpg');
  assert.equal(both.leadPatch.mockup_team_after_path, 'user/lead/after-team.jpg');

  const teamOnly = v2.planMockupStore({
    userId: 'user',
    leadId: 'lead',
    status: 'ready',
    variant: 'team',
    hasWarmImage: true,
    hasTeamImage: false,
    warmAlreadyReady: true
  });
  assert.equal(teamOnly.paths.warm, null);
  assert.equal(teamOnly.paths.team, 'user/lead/after-team.jpg');
  assert.equal(teamOnly.leadPatch.mockup_after_path, undefined);
  assert.equal(teamOnly.leadPatch.mockup_status, undefined);

  const teamFail = v2.planMockupStore({
    userId: 'user',
    leadId: 'lead',
    status: 'failed',
    variant: 'team',
    error: 'Team colors failed',
    warmAlreadyReady: true
  });
  assert.deepEqual(teamFail.leadPatch, {});
  assert.equal(teamFail.teamError, 'Team colors failed');
});

test('a team request sends a second variant and a missing favorite_team column still uses the phone choice', async () => {
  const { handlePost } = await import('../api/mockup-notify.mjs');
  const leadId = '11111111-1111-4111-8111-111111111111';
  const previousHook = process.env.MOCKUP_WEBHOOK_URL;
  const previousSecret = process.env.MOCKUP_UPLOAD_SECRET;
  const previousKey = process.env.MOCKUP_WEBHOOK_KEY;
  process.env.MOCKUP_WEBHOOK_URL = 'https://example.test/hook';
  process.env.MOCKUP_UPLOAD_SECRET = 'shared-secret';
  process.env.MOCKUP_WEBHOOK_KEY = 'grok-sender-key';
  let captured = null;
  let leadGets = 0;
  try {
    const res = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
      body: JSON.stringify({ lead_id: leadId, favorite_team: 'Philadelphia Eagles' })
    }), {
      requireUser: async () => ({ user: { id: '4823ce78-4e69-4a06-87ae-383d39a28446' }, token: 'token', response: null }),
      signPhoto: async () => 'https://signed.example/photo.jpg',
      fetch: async (url, options) => {
        captured = JSON.parse(options.body);
        return { ok: true, status: 200 };
      },
      rest: async (url, options) => {
        const target = String(url);
        if (target.includes('/rest/v1/app_settings')) {
          return { ok: false, data: { message: "Could not find the 'mockups_enabled' column of 'app_settings'" } };
        }
        if (target.includes('/rest/v1/leads') && (!options || options.method !== 'PATCH')) {
          leadGets += 1;
          if (target.includes('favorite_team')) {
            return { ok: false, data: { message: "Could not find the 'favorite_team' column of 'leads' in the schema cache" } };
          }
          return { ok: true, data: [{ id: leadId, user_id: '4823ce78-4e69-4a06-87ae-383d39a28446', mockup_before_path: 'user/lead/before.jpg' }] };
        }
        if (target.includes('/rest/v1/mockup_requests') && options && options.method === 'POST') {
          const row = JSON.parse(options.body);
          return { ok: true, data: [row] };
        }
        return { ok: true, data: [] };
      }
    });
    const body = await res.json();
    assert.equal(body.status, 'requested');
    assert.equal(leadGets, 2);
    assert.equal(captured.team.name, 'Philadelphia Eagles');
    assert.deepEqual(captured.team.colors, ['midnight green', 'white', 'silver']);
    assert.equal(captured.variants.length, 2);
    assert.equal(captured.variants[0].key, 'warm');
    assert.match(captured.variants[0].style.notes, /warm white, about 2700-3000K/);
    assert.match(captured.variants[0].style.notes, /Never straight up or down the house/);
    assert.match(captured.variants[0].style.wash, /The light floods the house/);
    assert.match(captured.variants[0].style.wash, /roughly a third to half of the story/);
    assert.match(captured.variants[0].style.never, /vertical lights/);
    assert.equal(captured.variants[1].key, 'team');
    assert.match(captured.variants[1].style.notes, /midnight green alternating with white and silver/);
    assert.match(captured.variants[1].style.notes, /Brightness: medium/);
    assert.match(captured.variants[1].style.notes, /The flood wash takes a tint of the team colors/);
    assert.match(captured.variants[1].style.wash, /The flood wash takes a tint of the team colors/);
  } finally {
    if (previousHook == null) delete process.env.MOCKUP_WEBHOOK_URL;
    else process.env.MOCKUP_WEBHOOK_URL = previousHook;
    if (previousSecret == null) delete process.env.MOCKUP_UPLOAD_SECRET;
    else process.env.MOCKUP_UPLOAD_SECRET = previousSecret;
    if (previousKey == null) delete process.env.MOCKUP_WEBHOOK_KEY;
    else process.env.MOCKUP_WEBHOOK_KEY = previousKey;
  }
});

test('turning mockups off does not call the webhook', async () => {
  const { handlePost } = await import('../api/mockup-notify.mjs');
  const previousHook = process.env.MOCKUP_WEBHOOK_URL;
  process.env.MOCKUP_WEBHOOK_URL = 'https://example.test/hook';
  let called = false;
  try {
    const res = await handlePost(new Request('https://sales-tracker-lf.vercel.app/api/mockup-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
      body: JSON.stringify({ lead_id: '11111111-1111-4111-8111-111111111111', favorite_team: 'Philadelphia Eagles' })
    }), {
      requireUser: async () => ({ user: { id: '22222222-2222-4222-8222-222222222222' }, token: 'token', response: null }),
      fetch: async () => { called = true; return { ok: true, status: 200 }; },
      rest: async (url) => {
        if (String(url).includes('/rest/v1/app_settings')) {
          return { ok: true, data: [{ mockups_enabled: false }] };
        }
        return { ok: true, data: [] };
      }
    });
    const body = await res.json();
    assert.equal(body.disabled, true);
    assert.equal(called, false);
  } finally {
    if (previousHook == null) delete process.env.MOCKUP_WEBHOOK_URL;
    else process.env.MOCKUP_WEBHOOK_URL = previousHook;
  }
});

test('the phone switch hides Night mockup, generation, and texting, then brings them back', async () => {
  const htmlPath = path.join(__dirname, '..', 'index.html');
  let html = fs.readFileSync(htmlPath, 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  const window = dom.window;
  const document = window.document;
  window.V2 = v2;
  window._v2Preview = true;
  window._mockupConfigured = true;
  const lead = {
    id: 'joan',
    status: 'pending',
    customer_name: 'Joan Connor',
    customer_phone: '(215) 362-4042',
    customer_address: '12 Oak Street, Doylestown, PA',
    appointment_at: new Date().toISOString(),
    product: 'roofline',
    is_cancelled: false,
    followup_stopped_reason: null,
    mockup_status: 'ready',
    mockup_before_path: 'user/joan/before.jpg',
    mockup_after_path: 'user/joan/after.jpg',
    mockup_team_after_path: 'user/joan/after-team.jpg',
    favorite_team: 'Philadelphia Eagles',
    mockup_error: null
  };
  window.sb = {
    from() {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        in() { return chain; },
        order() { return chain; },
        update() { return chain; },
        then(resolve) { resolve({ data: [lead], error: null }); }
      };
      return chain;
    },
    auth: { getSession: async () => ({ data: { session: null }, error: null }) }
  };
  lead.appointment_at = window.etLocalInputToIso(window.todayEtKey() + 'T15:00');
  window.localStorage.removeItem('cc_mockup_enabled');
  await window.loadAppointments();
  const more = document.querySelector('#todayCard .today-more');
  assert.ok(more);
  assert.match(more.textContent, /Night mockup/);
  assert.match(more.textContent, /Photo/);
  assert.match(document.querySelector('#todayCard').textContent, /Mockup ready/);
  window._editLead = lead;
  window.renderLeadMockup(lead);
  const panel = document.getElementById('esMockup');
  assert.match(panel.textContent, /No team given/);
  assert.match(panel.textContent, /Philadelphia Eagles/);
  assert.match(panel.textContent, /View warm white/);
  assert.match(panel.textContent, /View Philadelphia Eagles/);
  const select = document.getElementById('mockupTeamSelect');
  assert.equal(select.value, 'eagles');

  window.toggleMockupsEnabled();
  assert.equal(window.localStorage.getItem('cc_mockup_enabled'), 'false');
  const hidden = document.querySelector('#todayCard .today-more');
  assert.equal(hidden.textContent.includes('Night mockup'), false);
  assert.equal(hidden.textContent.includes('Photo'), false);
  assert.equal(hidden.textContent.includes('Try again'), false);
  assert.equal(document.querySelector('#todayCard').textContent.includes('Mockup ready'), false);
  assert.equal(document.getElementById('esMockup').textContent.trim(), '');
  assert.equal(document.getElementById('mockupEnabledToggle').getAttribute('data-mockup-toggle'), 'off');
  let posted = false;
  window.mileageSession = async () => ({ access_token: 'token', user: { id: 'user' } });
  window.fetch = async () => { posted = true; return { ok: true, json: async () => ({ status: 'requested' }) }; };
  await window.requestNightMockup('joan');
  assert.equal(posted, false);
  assert.equal(document.getElementById('mockupTeamSheet'), null);
  window._mockupLead = lead;
  await window.textMockup();
  assert.equal(posted, false);

  window.toggleMockupsEnabled();
  assert.equal(window.localStorage.getItem('cc_mockup_enabled'), 'true');
  assert.match(document.querySelector('#todayCard .today-more').textContent, /Night mockup/);
  assert.match(document.querySelector('#todayCard').textContent, /Mockup ready/);
  assert.equal(document.getElementById('mockupEnabledToggle').getAttribute('data-mockup-toggle'), 'on');
  assert.match(document.getElementById('esMockup').textContent, /View warm white/);
  window.requestNightMockup('joan');
  const sheet = document.getElementById('mockupTeamSheet');
  assert.ok(sheet);
  assert.match(sheet.textContent, /No team given/);
  assert.equal(document.getElementById('mockupTeamSheetSelect').value, 'eagles');
  document.getElementById('mockupTeamSheetSelect').value = '';
  const source = fs.readFileSync(htmlPath, 'utf8');
  const watch = source.slice(source.indexOf('function watchMockup'), source.indexOf('async function signedMockup'));
  assert.equal(watch.includes('textMockup'), false);
  assert.equal(watch.includes('openSmsComposer'), false);
});
