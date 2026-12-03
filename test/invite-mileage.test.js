const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const htmlPath = path.join(root, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
html = html.replace(/boot\(\);\s*<\/script>/, '</script>');

const dom = new JSDOM(html, {
  url: 'https://sales-tracker-lf.vercel.app/',
  runScripts: 'dangerously',
  pretendToBeVisual: true
});
const window = dom.window;
const document = window.document;

function mileageClient(userId, row) {
  window.sb = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: userId } } } })
    },
    from() {
      return {
        select() { return this; },
        eq(col, val) {
          assert.equal(col, 'user_id');
          assert.equal(val, userId);
          return this;
        },
        maybeSingle() {
          return Promise.resolve({ data: row, error: null });
        }
      };
    }
  };
}

test('login links to an invite-code signup and the page does not ship personal defaults', () => {
  const raw = fs.readFileSync(htmlPath, 'utf8');
  const logic = fs.readFileSync(path.join(root, 'lib', 'v2-logic.js'), 'utf8');
  const setup = fs.readFileSync(path.join(root, 'setup.sql'), 'utf8');
  assert.equal(raw.includes('221 Sunny Jim'), false);
  assert.equal(logic.includes('221 Sunny Jim'), false);
  assert.equal(setup.includes('221 Sunny Jim'), false);
  assert.equal(raw.includes('gtrfl.us'), false);
  assert.equal(raw.includes('/api/signup'), true);
  assert.equal(raw.includes('sb.auth.signUp'), false);
  assert.equal(raw.includes('SUPABASE_SERVICE_ROLE'), false);
  assert.equal(raw.includes('INVITE_CODE'), false);

  const link = document.getElementById('openSignup');
  assert.equal(link != null, true);
  const signup = document.getElementById('panelSignup');
  assert.equal(signup != null, true);
  assert.equal(signup.style.display, 'none');
  window.showAuthTab('signup');
  assert.equal(document.getElementById('panelLogin').style.display, 'none');
  assert.equal(signup.style.display, 'block');
  assert.equal(document.getElementById('signupCode') != null, true);
  assert.equal(document.getElementById('signupEmail') != null, true);
  assert.equal(document.getElementById('signupPass') != null, true);
  window.showAuthTab('login');
  assert.equal(document.getElementById('panelLogin').style.display, 'block');
  assert.equal(signup.style.display, 'none');

  const home = document.getElementById('mileageHome');
  assert.equal(home.value, '');
  assert.equal(home.placeholder.toLowerCase().includes('medford'), false);
  assert.equal(window.mileageHomeAddress(), '');
});

test('a rep with no saved home is not given another address from this phone', async () => {
  window.localStorage.setItem('mileage_home', '10 Private Rd');
  window.localStorage.setItem('lf_user_id', 'steve');
  window.claimBrowserForUser('rep-2');
  assert.equal(window.localStorage.getItem('mileage_home'), null);
  mileageClient('rep-2', null);
  await window.loadMileageSettings();
  assert.equal(window.mileageHomeAddress(), '');
  assert.equal(document.getElementById('mileageHome').value, '');
  assert.equal(document.getElementById('mileageHomePrompt').style.display, 'block');
});

test('the signed-in user still sees the home address saved on their own row', async () => {
  mileageClient('steve', { home_address: '10 Oak St', mileage_rate: 0.76 });
  window.claimBrowserForUser('steve');
  await window.loadMileageSettings();
  assert.equal(window.mileageHomeAddress(), '10 Oak St');
  assert.equal(document.getElementById('mileageHome').value, '10 Oak St');
  assert.equal(document.getElementById('mileageHomePrompt').style.display, 'none');
});

test('switching accounts drops the previous rep cache and keeps the same account', () => {
  window.localStorage.setItem('lf_user_id', 'steve');
  window.localStorage.setItem('fu_referral_link', 'https://example.com/steve');
  window.localStorage.setItem('cc_price_list', '[{"l":"Custom"}]');
  window.localStorage.setItem('gc_token', 'token-steve');
  window.claimBrowserForUser('steve');
  assert.equal(window.localStorage.getItem('fu_referral_link'), 'https://example.com/steve');
  assert.equal(window.localStorage.getItem('gc_token'), 'token-steve');

  window.claimBrowserForUser('rep-2');
  assert.equal(window.localStorage.getItem('lf_user_id'), 'rep-2');
  assert.equal(window.localStorage.getItem('fu_referral_link'), null);
  assert.equal(window.localStorage.getItem('cc_price_list'), null);
  assert.equal(window.localStorage.getItem('gc_token'), null);
});
