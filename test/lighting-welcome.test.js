const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

function extractFunction(source, name) {
  const start = source.search(new RegExp('function ' + name + '\\s*\\('));
  if (start < 0) throw new Error('missing function ' + name);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

const WELCOME = "Hi [First name], welcome to Lights by LeafFilter! We're excited to get your permanent lights installed. You can download the app and watch the quick setup videos here: https://leaffilterlighting.com/resources/app-manual/ — Steve";

const names = [
  'smsFirstName',
  'fuProductLabel',
  'fuReferralLinkValue',
  'fuNoTextReason',
  'fuGroupKey',
  'fuAddDays',
  'fuSeasonalDate',
  'fuSchedule',
  'fuReferralSteps',
  'fuReferralPlan',
  'fuWelcomePlan',
  'fuPlan',
  'fillFuMsg',
  'defaultFuTemplates',
  'fuPhoneKey',
  'fuIsDoNotText',
  'fuCustomerNameKey',
  'fuDoNotTextPhones',
  'fuDoNotTextNames',
  'fuNameSuppressed',
  'fuSameCustomer',
  'leadSmsSuppressed',
  'fuLeadHasPhone',
  'fuDueTextRows',
  'fuFollowUpListRows',
  'fuTouchLeadPatch',
  'mergeFuTemplates',
  'fuWelcomeEligible'
];

const api = new Function(
  'const FU_OPT_OUT = "If you\'d rather I not follow up, just let me know.";\n' +
  names.map(name => extractFunction(html, name)).join('\n') +
  '\nreturn { fillFuMsg, defaultFuTemplates, fuWelcomePlan, fuPlan, fuDueTextRows, fuFollowUpListRows, fuTouchLeadPatch, mergeFuTemplates, fuWelcomeEligible };'
)();

const {
  fillFuMsg,
  defaultFuTemplates,
  fuWelcomePlan,
  fuPlan,
  fuDueTextRows,
  fuFollowUpListRows,
  fuTouchLeadPatch,
  mergeFuTemplates,
  fuWelcomeEligible
} = api;

function soldLighting(extra) {
  return Object.assign({
    id: 'ltg-1',
    status: 'sold',
    product: 'roofline',
    sales_date: '2026-12-23',
    install_date: '2026-12-30',
    customer_name: 'Linda Coleman',
    customer_phone: '5555550100',
    followup_done: true,
    followup_status: 'stopped',
    followup_stopped_reason: 'sold',
    is_cancelled: false
  }, extra);
}

test('the default Lighting welcome text uses the approved wording and first-name placeholder', () => {
  const defaults = defaultFuTemplates();
  assert.equal(defaults.welcome.lighting_welcome, WELCOME);
  assert.equal(WELCOME.includes('{first_name}'), false);
  assert.equal(WELCOME.includes('[First name]'), true);
  assert.equal(WELCOME.includes('Coleman'), false);
  const filled = fillFuMsg(defaults.welcome.lighting_welcome, 'Linda Coleman', 'Steve', 'roofline');
  assert.equal(
    filled,
    "Hi Linda, welcome to Lights by LeafFilter! We're excited to get your permanent lights installed. You can download the app and watch the quick setup videos here: https://leaffilterlighting.com/resources/app-manual/ — Steve"
  );
  assert.equal(filled.includes('Linda Coleman'), false);
  assert.equal(fillFuMsg(WELCOME, '   ', 'Steve'), "Hi, welcome to Lights by LeafFilter! We're excited to get your permanent lights installed. You can download the app and watch the quick setup videos here: https://leaffilterlighting.com/resources/app-manual/ — Steve");
});

test('a saved Lighting welcome template overrides the default and leaves other texts alone', () => {
  const merged = mergeFuTemplates(defaultFuTemplates(), {
    welcome: { lighting_welcome: 'Hi [First name], custom lighting welcome.' }
  });
  assert.equal(merged.welcome.lighting_welcome, 'Hi [First name], custom lighting welcome.');
  assert.equal(merged.confirm.appt_confirm, defaultFuTemplates().confirm.appt_confirm);
  assert.equal(merged.referral.roofline.referral_install, defaultFuTemplates().referral.roofline.referral_install);
  const blank = mergeFuTemplates(defaultFuTemplates(), { welcome: { lighting_welcome: '   ' } });
  assert.equal(blank.welcome.lighting_welcome, WELCOME);
});

test('a Lighting sale sold today queues the welcome text immediately', () => {
  const plan = fuPlan(soldLighting(), [], '2026-12-23');
  assert.equal(plan.group, 'welcome');
  assert.equal(plan.bucket, 'today');
  assert.equal(plan.step.key, 'lighting_welcome');
  assert.equal(plan.date, '2026-12-23');
  const viaWelcome = fuWelcomePlan(soldLighting(), [], '2026-12-23');
  assert.equal(viaWelcome.group, 'welcome');
  assert.equal(fuWelcomeEligible(soldLighting(), '2026-12-23'), true);
});

test('LeafFilter sales, no-sales, cancelled jobs, and older Lighting sales do not get a welcome text', () => {
  assert.equal(fuWelcomePlan(soldLighting({ product: 'leaffilter' }), [], '2026-12-23'), null);
  assert.equal(fuWelcomeEligible(soldLighting({ product: 'leaffilter' }), '2026-12-23'), false);
  assert.equal(fuPlan(soldLighting({ product: 'leaffilter' }), [], '2026-12-23').group, 'referral');
  assert.equal(fuWelcomePlan(soldLighting({ status: 'not_sold', reasonLabel: 'Too much', followup_status: 'active', followup_done: false, followup_stopped_reason: null }), [], '2026-12-23'), null);
  assert.equal(fuWelcomePlan(soldLighting({ is_cancelled: true }), [], '2026-12-23'), null);
  assert.equal(fuWelcomePlan(soldLighting({ sales_date: '2026-12-20' }), [], '2026-12-23'), null);
  const older = fuPlan(soldLighting({ sales_date: '2026-10-01', install_date: '2026-11-01' }), [], '2026-10-22');
  assert.equal(older.group, 'referral');
  assert.equal(older.step.key, 'referral_install');
});

test('a pending Lighting welcome stays queued after the sale day until it is sent', () => {
  const pending = { 'ltg-1': true };
  const later = fuWelcomePlan(soldLighting({ sales_date: '2026-12-20' }), [], '2026-12-23', {}, null, pending);
  assert.equal(later.group, 'welcome');
  assert.equal(later.bucket, 'overdue');
  assert.equal(fuPlan(soldLighting({ sales_date: '2026-12-20' }), [], '2026-12-23', {}, null, pending).step.key, 'lighting_welcome');
  assert.equal(fuWelcomeEligible(soldLighting({ sales_date: '2026-12-20' }), '2026-12-23', pending), true);
});

test('sending the welcome text clears it and does not block the later referral sequence', () => {
  const sent = fuWelcomePlan(soldLighting(), [{ step_key: 'lighting_welcome', sent_on: '2026-12-23' }], '2026-12-23');
  assert.equal(sent, null);
  const afterSend = fuPlan(soldLighting(), [{ step_key: 'lighting_welcome', sent_on: '2026-12-23' }], '2026-12-23');
  assert.equal(afterSend.group, 'referral');
  assert.equal(afterSend.bucket, 'upcoming');
  assert.equal(afterSend.step.key, 'referral_install');
  const referralDue = fuPlan(
    soldLighting({ install_date: '2026-12-22' }),
    [{ step_key: 'lighting_welcome', sent_on: '2026-12-23' }],
    '2026-12-23'
  );
  assert.equal(referralDue.group, 'referral');
  assert.equal(referralDue.bucket, 'today');
  assert.equal(referralDue.hold, false);
  assert.equal(fuTouchLeadPatch({
    plan: { group: 'welcome', step: { key: 'lighting_welcome', num: 1, total: 1 } },
    salesDate: '2026-12-23',
    product: 'roofline'
  }), null);
});

test('do-not-text Lighting customers are left out of the welcome queue', () => {
  const stopped = fuWelcomePlan(soldLighting({
    followup_status: 'stopped',
    followup_stopped_reason: 'Do not text'
  }), [], '2026-12-23');
  assert.equal(stopped.bucket, 'done');
  assert.equal(stopped.stoppedReason, 'Do not text');
  const due = fuDueTextRows([
    {
      id: 'welcome',
      phone: '5555550100',
      plan: { bucket: 'today', group: 'welcome', step: { key: 'lighting_welcome' }, date: '2026-12-23' }
    },
    {
      id: 'other',
      phone: '5555550199',
      plan: { bucket: 'today', group: 'price', step: { key: 'day2' }, date: '2026-12-23' }
    }
  ]);
  assert.deepEqual(due.map(row => row.id).sort(), ['other', 'welcome']);
  const listed = fuFollowUpListRows([
    {
      id: 'welcome',
      phone: '5555550100',
      plan: { bucket: 'today', group: 'welcome', step: { key: 'lighting_welcome' }, date: '2026-12-23' }
    }
  ]);
  assert.deepEqual(listed.map(row => row.id), ['welcome']);
});

test('Settings can edit the Lighting welcome text and a sale offers a one-tap send', () => {
  assert.equal(html.includes('Lighting Welcome Text'), true);
  assert.equal(html.includes('fuWelcomeTemplate'), true);
  assert.equal(html.includes('id="welcomeSendBar"'), true);
  assert.equal(html.includes('Send Welcome Text'), true);
  assert.equal(html.includes('function offerLightingWelcomeText'), true);
  assert.equal(html.includes('function sendLightingWelcomeText'), true);
  assert.equal(html.includes('openSmsComposer'), true);
  assert.equal(html.includes("step_key: 'lighting_welcome'") || html.includes('lighting_welcome'), true);
});

test('saving a Lighting sale offers the welcome text, and a LeafFilter sale does not', async () => {
  let page = fs.readFileSync(htmlPath, 'utf8');
  page = page.replace(/<script src="[^"]+"><\/script>\n/g, '');
  page = page.replace(/boot\(\);\s*<\/script>/, '</script>');
  const dom = new JSDOM(page, {
    url: 'https://sales-tracker-lf.vercel.app/',
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });
  const window = dom.window;
  const document = window.document;
  window.scrollTo = () => {};
  window.saveLocationForLead = () => {};
  window.scheduleMileageRecalc = () => {};
  window.loadAppointments = async () => {};
  window.stopOpenFollowupsForSale = async () => {};
  window.loadTextToday = async () => {};

  const inserts = [];
  window.sb = {
    auth: { getSession: async () => ({ data: { session: null }, error: null }) },
    from(table) {
      const state = { table, action: 'select', payload: null, filters: [], single: false };
      function finish() {
        if (state.action === 'insert' || state.action === 'update') {
          inserts.push({ table, action: state.action, payload: state.payload });
          const row = Object.assign({ id: 'sold-ltg' }, state.payload || {});
          return Promise.resolve({ data: state.single ? row : [row], error: null });
        }
        return Promise.resolve({ data: state.single ? null : [], error: null });
      }
      const chain = new Proxy({}, {
        get(_target, prop) {
          if (typeof prop !== 'string') return undefined;
          if (prop === 'then') return (resolve, reject) => finish().then(resolve, reject);
          if (prop === 'single' || prop === 'maybeSingle') return () => { state.single = true; return finish(); };
          if (prop === 'insert') return (payload) => { state.action = 'insert'; state.payload = payload; return chain; };
          if (prop === 'update') return (payload) => { state.action = 'update'; state.payload = payload; return chain; };
          if (prop === 'select') return () => chain;
          if (prop === 'eq') return (col, val) => { state.filters.push([col, val]); return chain; };
          return () => chain;
        }
      });
      return chain;
    }
  };

  document.getElementById('saleAmt').value = '4500';
  document.getElementById('soldCustName').value = 'Linda Coleman';
  document.getElementById('soldCustPhone').value = '5555550100';
  document.getElementById('salesDate').value = window.todayEtKey();
  window.setResultProduct('roofline');
  const lightingSaved = await window.submitLead('sold');
  assert.equal(lightingSaved, true);
  const bar = document.getElementById('welcomeSendBar');
  assert.equal(bar.classList.contains('show'), true);
  assert.match(bar.textContent, /Send Welcome Text/);

  const opened = [];
  window.smsWindowOpen = () => true;
  window.openSmsComposer = (phone, msg) => { opened.push({ phone, msg }); };
  await window.sendLightingWelcomeText();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].phone.replace(/\D/g, '').endsWith('5555550100'), true);
  assert.match(opened[0].msg, /^Hi Linda, welcome to Lights by LeafFilter!/);
  assert.equal(opened[0].msg.includes('Linda Coleman'), false);
  assert.equal(inserts.some(row => row.table === 'followup_touches' && row.payload && row.payload.step_key === 'lighting_welcome'), true);

  bar.classList.remove('show');
  document.getElementById('saleAmt').value = '3200';
  document.getElementById('soldCustName').value = 'Pat Cole';
  document.getElementById('soldCustPhone').value = '5555550199';
  window.setResultProduct('leaffilter');
  const leafSaved = await window.submitLead('sold');
  assert.equal(leafSaved, true);
  assert.equal(document.getElementById('welcomeSendBar').classList.contains('show'), false);
});
