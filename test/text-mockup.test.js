const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const v2 = require('../lib/v2-logic.js');

const EXPECTED_TEXT = "Hi Linda, here's a preview of what permanent lighting would look like on your home tonight. Let me know what you think! - Steve";

test('mockup style puts lights under the soffit and keeps the shingles dark', () => {
  const style = v2.MOCKUP_STYLE;
  assert.match(style, /underneath the soffit/);
  assert.match(style, /tucked under the roof overhang/);
  assert.match(style, /shining down on the siding/);
  assert.match(style, /No lights on the roof shingles, roof surface, ridge, drip edge, or on top of gutters/);
  assert.match(style, /Shingles stay dark/);
  assert.match(style, /Lights only under the soffit along the horizontal eaves around the house/);
  assert.match(style, /under the gable rake overhangs up to each peak/);
  assert.match(style, /No vertical runs/);
  assert.match(style, /about every 12 inches/);
  assert.match(style, /warm white, about 2700-3000K/);
  assert.match(style, /rich deep-blue to purple twilight/);
  assert.match(style, /each gable triangle under a lit rake is filled with glow/);
  assert.match(style, /roughly a third to half of the story/);
  assert.match(style, /fading smoothly downward/);
  assert.equal(style.toLowerCase().includes('on the roof shingles, roof surface') && style.includes('Lights are installed underneath the soffit'), true);
  const team = v2.resolveMockupTeam({ teamId: 'eagles' });
  assert.match(team.notes, /underneath the soffit/);
  assert.match(team.notes, /Shingles stay dark/);
  assert.match(team.notes, /No vertical runs/);
  assert.match(team.notes, /The flood wash takes a tint of the team colors/);
  const prompt = v2.mockupRoutinePrompt('https://sales-tracker-lf.vercel.app');
  assert.match(prompt, /underneath the soffit/);
  assert.match(prompt, /Shingles stay dark/);
  assert.match(prompt, /No lights on the roof shingles/);
  assert.match(v2.mockupLookSummary(), /underneath the soffit/);
  assert.match(v2.mockupLookSummary(), /no lights on the shingles/);
});

test('text mockup uses the customer first name and stays editable', () => {
  assert.match(v2.MOCKUP_TEXT_DEFAULT, /\[First name\]/);
  assert.equal(v2.mockupTextBody(v2.MOCKUP_TEXT_DEFAULT, 'Linda Coleman'), EXPECTED_TEXT);
  assert.equal(EXPECTED_TEXT.includes('Coleman'), false);
  assert.equal(v2.mockupTextBody('Hi [First name], custom note', 'Mary Ann Sullivan'), 'Hi Mary, custom note');
  assert.equal(v2.mockupTextBody('   ', 'Joan Connor').includes('Joan'), true);
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="mockupSmsTemplate"/);
  assert.match(html, /Save night mockup text/);
  assert.match(html, /here's a preview of what permanent lighting would look like on your home tonight/);
});

test('text mockup is offered only on the owner lead when a picture is ready', () => {
  const own = '4823ce78-4e69-4a06-87ae-383d39a28446';
  const other = '11111111-1111-4111-8111-111111111111';
  const ready = {
    user_id: own,
    mockup_status: 'ready',
    mockup_after_path: 'own/lead/after.jpg',
    mockup_team_after_path: 'own/lead/after-team.jpg',
    favorite_team: 'Philadelphia Eagles'
  };
  const both = v2.mockupTextOffer({ lead: ready, userId: own, enabled: true, textsOff: false });
  assert.equal(both.show, true);
  assert.equal(both.needsPick, true);
  assert.deepEqual(both.choices.map(choice => choice.key), ['warm', 'team']);
  const warmOnly = v2.mockupTextOffer({
    lead: { user_id: own, mockup_status: 'ready', mockup_after_path: 'own/lead/after.jpg' },
    userId: own,
    enabled: true
  });
  assert.equal(warmOnly.show, true);
  assert.equal(warmOnly.needsPick, false);
  assert.equal(warmOnly.choices[0].key, 'warm');
  assert.equal(v2.mockupTextOffer({ lead: ready, userId: other, enabled: true }).show, false);
  assert.equal(v2.mockupTextOffer({
    lead: { user_id: own, mockup_status: 'in_progress', mockup_after_path: 'own/lead/after.jpg' },
    userId: own,
    enabled: true
  }).show, false);
  assert.equal(v2.mockupTextOffer({ lead: ready, userId: own, enabled: false }).show, false);
  assert.equal(v2.mockupTextOffer({ lead: ready, userId: own, enabled: true, textsOff: true }).show, false);
  assert.equal(v2.mockupTextOffer({
    lead: { user_id: own, mockup_status: 'ready' },
    userId: own,
    enabled: true
  }).show, false);
});

test('file share opens the sheet and a phone without it saves the image for a manual text', () => {
  assert.deepEqual(v2.mockupSharePlan(true), { mode: 'share', sends: false });
  const fallback = v2.mockupSharePlan(false);
  assert.equal(fallback.mode, 'fallback');
  assert.equal(fallback.sends, false);
  assert.match(fallback.tip, /Attach it in Messages/);
  assert.equal(v2.mockupShareError({ name: 'AbortError' }).silent, true);
  assert.equal(v2.mockupShareError({ name: 'AbortError' }).toast, '');
  assert.equal(v2.mockupShareError(new Error('nope')).silent, false);
});

function appWindow() {
  let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  const window = dom.window;
  window.V2 = v2;
  window._v2Preview = true;
  window._mockupConfigured = true;
  window._userId = '4823ce78-4e69-4a06-87ae-383d39a28446';
  window.localStorage.removeItem('cc_mockup_sms');
  window.localStorage.removeItem('cc_mockup_enabled');
  return window;
}

test('Text mockup shares a jpeg for this rep and stays quiet if the sheet is cancelled', async () => {
  const window = appWindow();
  const document = window.document;
  const own = window._userId;
  const lead = {
    id: 'joan',
    user_id: own,
    customer_name: 'Joan Connor',
    customer_phone: '(215) 362-4042',
    mockup_status: 'ready',
    mockup_after_path: 'own/joan/after.jpg',
    mockup_team_after_path: 'own/joan/after-team.jpg',
    favorite_team: 'Philadelphia Eagles'
  };
  window.sb = {
    auth: { getSession: async () => ({ data: { session: { user: { id: own } } } }) },
    storage: {
      from() {
        return { createSignedUrl: async () => ({ data: { signedUrl: 'https://files.example/mockup.jpg' }, error: null }) };
      }
    }
  };
  await window.ensureUserId();
  let fetches = 0;
  window.fetch = async () => {
    fetches += 1;
    return { ok: true, blob: async () => new window.Blob(['jpeg-bytes'], { type: 'image/jpeg' }) };
  };
  let shared = null;
  let shareError = null;
  window.navigator.share = async (payload) => {
    if (shareError) throw shareError;
    shared = payload;
  };
  window.navigator.canShare = (payload) => !!(payload && payload.files && payload.files.length);
  const toasts = [];
  window.toast = (msg) => { toasts.push(msg); };
  window.URL.createObjectURL = () => 'blob:night-mockup';
  window.URL.revokeObjectURL = () => {};
  let sms = null;
  window.openSmsComposer = (phone, msg) => { sms = { phone, msg }; };
  window._editLead = lead;
  window.renderLeadMockup(lead);
  const panel = document.getElementById('esMockup');
  assert.match(panel.innerHTML, /data-text-mockup="1"/);
  assert.match(panel.textContent, /Text mockup/);
  const stranger = Object.assign({}, lead, { id: 'other', user_id: '11111111-1111-4111-8111-111111111111' });
  window.renderLeadMockup(stranger);
  assert.equal(document.getElementById('esMockup').innerHTML.includes('data-text-mockup'), false);
  window.renderLeadMockup(lead);

  await window.startTextMockup('joan');
  const sheet = document.getElementById('textMockupSheet');
  assert.ok(sheet);
  assert.match(sheet.textContent, /Warm white/);
  assert.match(sheet.textContent, /Philadelphia Eagles/);
  assert.match(sheet.textContent, /Both/);
  assert.equal(shared, null);

  await window.chooseTextMockup('both');
  assert.equal(fetches, 2);
  assert.equal(shared.files.length, 2);
  assert.equal(shared.files[0].type, 'image/jpeg');
  assert.equal(shared.files[1].type, 'image/jpeg');
  assert.equal(shared.files[0].name, 'night-mockup.jpg');
  assert.equal(shared.files[1].name, 'night-mockup-team.jpg');
  assert.equal(shared.text, "Hi Joan, here's a preview of what permanent lighting would look like on your home tonight. Let me know what you think! - Steve");
  assert.equal(shared.text.includes('Connor'), false);
  assert.equal(sms, null);
  assert.equal(document.getElementById('textMockupSheet'), null);

  shared = null;
  shareError = Object.assign(new Error('cancel'), { name: 'AbortError' });
  await window.chooseTextMockup('warm');
  assert.equal(shared, null);
  assert.equal(sms, null);
  assert.equal(toasts.some(msg => /could not open/i.test(msg)), false);

  window.navigator.canShare = () => false;
  shareError = null;
  const clicks = [];
  document.addEventListener('click', (event) => {
    const node = event.target;
    if (node && node.tagName === 'A' && node.download) clicks.push(node.download);
  }, true);
  await window.chooseTextMockup('warm');
  assert.equal(shared, null);
  assert.deepEqual(clicks, ['night-mockup.jpg']);
  assert.equal(sms.phone, '(215) 362-4042');
  assert.match(sms.msg, /^Hi Joan,/);
  assert.equal(toasts.some(msg => /Attach it in Messages/.test(msg)), true);
});
