const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

function appWindow() {
  let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
  html = html.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(html, { url: 'https://sales-tracker-lf.vercel.app/', runScripts: 'dangerously', pretendToBeVisual: true });
  return dom.window;
}

test('home address and Grok settings live in My Profile and not in the other settings sections', () => {
  const window = appWindow();
  const document = window.document;
  const profile = document.getElementById('profileSection');
  const miles = document.getElementById('mileageSettingsSection');
  const sms = document.getElementById('smsConfigSection');
  assert.equal(profile.contains(document.getElementById('mileageHome')), true);
  assert.equal(profile.contains(document.getElementById('mileageHomePrompt')), true);
  assert.equal(profile.contains(document.getElementById('ownMockupBot')), true);
  assert.equal(profile.contains(document.getElementById('copySetupPrompt')), true);
  assert.equal(document.getElementById('grokReferralUrl'), null);
  assert.equal(miles.contains(document.getElementById('mileageHome')), false);
  assert.equal(miles.contains(document.getElementById('mileageRate')), true);
  assert.equal(sms.contains(document.getElementById('ownMockupBot')), false);
  assert.equal(sms.contains(document.getElementById('fuReferralLink')), true);
  assert.equal(document.querySelectorAll('#mileageHome').length, 1);
  const advanced = document.getElementById('mockupAdvanced');
  assert.equal(advanced.contains(document.getElementById('mockupWebhookUrl')), true);
  assert.equal(advanced.contains(document.getElementById('mockupUploadKey')), true);
  assert.equal(document.getElementById('mockupConnectionStatus').textContent, 'Not connected');
});

test('saving the profile keeps the home address on the same mileage keys', async () => {
  const window = appWindow();
  const document = window.document;
  const userId = 'rep-home';
  let saved = null;
  window.sb = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: userId } } } })
    },
    from(table) {
      assert.equal(table, 'mileage_settings');
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          return Promise.resolve({ data: { home_address: '', mileage_rate: 0.725 }, error: null });
        },
        upsert(row) {
          saved = row;
          return Promise.resolve({ error: null });
        }
      };
    }
  };
  await window.loadMileageSettings();
  document.getElementById('mileageHome').value = '  10 Oak St  ';
  const ok = await window.persistHomeAddress(document.getElementById('mileageHome').value);
  assert.equal(ok, true);
  assert.equal(window.mileageHomeAddress(), '10 Oak St');
  assert.equal(window.localStorage.getItem('mileage_home:' + userId), '10 Oak St');
  assert.equal(saved.user_id, userId);
  assert.equal(saved.home_address, '10 Oak St');
  assert.equal(saved.mileage_rate, 0.725);
  assert.equal(typeof saved.updated_at, 'string');
});
