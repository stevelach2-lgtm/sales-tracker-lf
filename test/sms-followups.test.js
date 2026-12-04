const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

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

const names = [
  'smsFirstName',
  'fuProductLabel',
  'fuLeadHasPhone',
  'fuReferralLinkValue',
  'fuReferralSteps',
  'fuReferralBackfillMap',
  'fuReferralPlan',
  'fillFuMsg',
  'fuNoTextReason',
  'fuGroupKey',
  'fuAddDays',
  'fuSeasonalDate',
  'smsAllowedAtHour',
  'fuEtDateParts',
  'fuFollowUpOn',
  'fuSchedule',
  'fuPlan',
  'fuDontTextPatch',
  'fuResumeTextPatch',
  'fuEnrollPatch',
  'fuPhoneKey',
  'fuIsDoNotText',
  'fuCustomerNameKey',
  'fuDoNotTextPhones',
  'fuDoNotTextNames',
  'fuNameSuppressed',
  'fuSameCustomer',
  'fuDueTextRows',
  'fuFollowUpListRows',
  'leadSmsSuppressed',
  'defaultFuTemplates'
];
const api = new Function(
  'const FU_OPT_OUT = "If you\'d rather I not follow up, just let me know.";\n' +
  names.map(name => extractFunction(html, name)).join('\n') +
  '\nreturn { smsFirstName, fuProductLabel, fuReferralLinkValue, fuReferralSteps, fuReferralBackfillMap, fillFuMsg, fuNoTextReason, fuGroupKey, fuPlan, fuDontTextPatch, fuResumeTextPatch, fuEnrollPatch, fuPhoneKey, fuIsDoNotText, fuDoNotTextPhones, fuDoNotTextNames, fuNameSuppressed, fuSameCustomer, fuDueTextRows, fuFollowUpListRows, leadSmsSuppressed, defaultFuTemplates };'
)();

const { smsFirstName, fuProductLabel, fuReferralLinkValue, fuReferralSteps, fuReferralBackfillMap, fillFuMsg, fuNoTextReason, fuGroupKey, fuPlan, fuDontTextPatch, fuResumeTextPatch, fuEnrollPatch, fuPhoneKey, fuIsDoNotText, fuDoNotTextPhones, fuDoNotTextNames, fuNameSuppressed, fuSameCustomer, fuDueTextRows, fuFollowUpListRows, leadSmsSuppressed, defaultFuTemplates } = api;

const named = "Hi [Name], it's [RepName] from [Product]. Thanks for letting me show you the gutter guards. I know the price was more than you wanted to spend. I'm happy to answer questions or walk through the quote again if that helps. If you'd rather I not follow up, just let me know.\n– [RepName]";
const noSale = "Hi, it's [RepName] from [Product], just following up on the quote I gave you yesterday. I've got an open install slot coming up if you want to lock in that pricing. Any questions, just text me back.";

test('saved template wording stays exactly as written', () => {
  const saved = defaultFuTemplates().followup.leaffilter.nextday;
  assert.equal(saved, noSale);
  assert.equal(defaultFuTemplates().followup.roofline.nextday, noSale);
  assert.equal(saved.includes('[Name]'), false);
  assert.equal(saved.includes('[RepName]'), true);
  assert.equal(saved.includes('[Product]'), true);
});

test('Linda Coleman is filled as Linda and the rest of the template is unchanged', () => {
  const msg = fillFuMsg(named, 'Linda Coleman', 'Steve');
  assert.equal(
    msg,
    named.replaceAll('[Name]', 'Linda').replaceAll('[Product]', 'LeafFilter').replaceAll('[RepName]', 'Steve')
  );
  assert.equal(msg.includes('Linda Coleman'), false);
  assert.equal(msg.includes('there'), false);
  assert.equal(msg.includes('[Product]'), false);
});

test('trims whitespace and skips leading titles', () => {
  assert.equal(smsFirstName('  Linda   Coleman  '), 'Linda');
  assert.equal(smsFirstName('Mr. Linda Coleman'), 'Linda');
  assert.equal(smsFirstName('Mrs Linda Coleman'), 'Linda');
  assert.equal(smsFirstName('Ms. Linda Coleman'), 'Linda');
  assert.equal(smsFirstName('Dr Linda Coleman'), 'Linda');
  assert.equal(smsFirstName('Mr. and Mrs. Linda Coleman'), 'Linda');
  assert.equal(fillFuMsg('Hi [Name], it is [RepName].', 'Dr. Linda Coleman', 'Steve'), 'Hi Linda, it is Steve.');
});

test('an initial or a blank name becomes a greeting with no name', () => {
  assert.equal(smsFirstName(''), '');
  assert.equal(smsFirstName('   '), '');
  assert.equal(smsFirstName('J Coleman'), '');
  assert.equal(smsFirstName('J. Coleman'), '');
  assert.equal(smsFirstName('Dr. J. Smith'), '');
  assert.equal(smsFirstName('Mr.'), '');
  const blank = fillFuMsg(named, '   ', 'Steve');
  const initial = fillFuMsg(named, 'J. Coleman', 'Steve');
  const expected = named.replace('[Name]', '').replace(/[ \t]+,/g, ',').replaceAll('[RepName]', 'Steve').replace(/^ /, '');
  assert.equal(blank, "Hi, it's Steve from LeafFilter. Thanks for letting me show you the gutter guards. I know the price was more than you wanted to spend. I'm happy to answer questions or walk through the quote again if that helps. If you'd rather I not follow up, just let me know.\n– Steve");
  assert.equal(initial, blank);
  assert.equal(blank.includes('there'), false);
  assert.equal(blank.includes('J.'), false);
  assert.equal(expected.startsWith('Hi,'), true);
});

test('No demo, No one home, and No show are out of the cadence and stopped', () => {
  for (const label of ['No demo', 'No one home', 'No show']) {
    assert.equal(fuGroupKey(label, ''), null);
    const plan = fuPlan({
      status: 'not_sold',
      sales_date: '2026-10-01',
      product: 'leaffilter',
      notes: '',
      reasonLabel: label,
      followup_done: false,
      followup_status: 'active',
      followup_stopped_reason: null,
      is_cancelled: false
    }, [], '2026-10-20');
    assert.equal(plan, null, label);
    const patch = fuEnrollPatch(label, '', '2026-10-01', 'leaffilter', '5555550100', 'Linda Coleman');
    assert.equal(patch.followup_status, 'stopped', label);
    assert.equal(patch.followup_done, true, label);
    assert.equal(patch.followup_date, null, label);
    assert.ok(patch.followup_stopped_reason, label);
    assert.equal(patch.followup_name, null);
    assert.equal(patch.customer_name, null);
    assert.equal(patch.customer_phone, null);
    assert.equal(patch.phone_hold, false);
  }
  assert.equal(fuNoTextReason('No demo'), 'no_demo');
  assert.equal(fuNoTextReason('No one home'), 'no_one_home');
  assert.equal(fuNoTextReason('No show'), 'no_show');
});

test('Spouse not home still gets a follow-up text cadence', () => {
  assert.equal(fuNoTextReason('Spouse not home'), '');
  assert.equal(fuGroupKey('Spouse not home', ''), 'followup');
  const patch = fuEnrollPatch('Spouse not home', '', '2026-10-01', 'leaffilter', '5555550100', 'Linda Coleman');
  assert.equal(patch.followup_status, 'active');
  assert.equal(patch.followup_stopped_reason, null);
  assert.equal(patch.followup_done, false);
  assert.equal(patch.followup_date, '2026-10-02');
  assert.equal(patch.followup_name, null);
  assert.equal(patch.customer_name, null);
  assert.equal(patch.customer_phone, '5555550100');
  assert.equal(patch.phone_hold, true);
  const plan = fuPlan({
    status: 'not_sold',
    sales_date: '2026-10-01',
    product: 'leaffilter',
    notes: '',
    reasonLabel: 'Spouse not home',
    followup_done: false,
    followup_status: 'active',
    followup_date: '2026-10-03',
    is_cancelled: false
  }, [], '2026-10-02');
  assert.equal(plan && plan.bucket, 'today');
  assert.equal(plan.date, '2026-10-02');
  assert.equal(plan.step && plan.step.key, 'nextday');
  assert.equal(plan.group, 'followup');
});

test('an unsent first text is due the day after the appointment', () => {
  const lead = {
    status: 'not_sold',
    sales_date: '2026-10-01',
    product: 'leaffilter',
    notes: '',
    reasonLabel: 'Too much',
    followup_done: false,
    followup_status: 'active',
    followup_date: '2026-10-03',
    is_cancelled: false
  };
  const sameDay = fuPlan(lead, [], '2026-10-01');
  assert.equal(sameDay.bucket, 'upcoming');
  assert.equal(sameDay.date, '2026-10-02');
  assert.equal(sameDay.step.key, 'nextday');
  const nextDay = fuPlan(lead, [], '2026-10-02');
  assert.equal(nextDay.bucket, 'today');
  const sentFirst = fuPlan(lead, [{ step_key: 'nextday', sent_on: '2026-10-02' }], '2026-10-08');
  assert.equal(sentFirst.bucket, 'done');
  assert.equal(sentFirst.stoppedReason, 'completed');
  const fromAppt = fuPlan(Object.assign({}, lead, { appointment_at: '2026-10-01T19:00:00.000Z' }), [], '2026-10-01');
  assert.equal(fromAppt.date, '2026-10-02');
  const quiet = fuPlan(Object.assign({}, lead, { appointment_at: '2026-10-02T02:30:00.000Z' }), [], '2026-10-01');
  assert.equal(quiet.date, '2026-10-03');
});

test('[Product] is filled from the lead product and literal LeafFilter is left alone', () => {
  assert.equal(fuProductLabel('leaffilter'), 'LeafFilter');
  assert.equal(fuProductLabel('roofline'), 'permanent lighting');
  assert.equal(fuProductLabel(undefined), 'LeafFilter');
  const defaults = defaultFuTemplates();
  assert.equal(defaults.followup.leaffilter.nextday.includes('[Product]'), true);
  assert.equal(defaults.followup.leaffilter.nextday.includes('[Name]'), false);
  assert.equal(JSON.stringify(defaults).includes('[Product]'), true);
  const lighting = fillFuMsg(noSale, '', 'Steve', 'roofline');
  assert.equal(lighting.includes('permanent lighting'), true);
  assert.equal(lighting.includes('LeafFilter'), false);
  assert.equal(lighting.includes('[Product]'), false);
  const saved = fillFuMsg("Hi [Name], checking on [Product].", 'Linda Coleman', 'Steve', 'roofline');
  assert.equal(saved, 'Hi Linda, checking on permanent lighting.');
  const literal = fillFuMsg("Hi [Name], it's [RepName] from LeafFilter.", 'Linda Coleman', 'Steve', 'roofline');
  assert.equal(literal, "Hi Linda, it's Steve from LeafFilter.");
});

test('the no-sale step is one text about a day later', () => {
  assert.equal(html.includes("nextday: 'Next day'"), true);
  assert.equal(html.includes('About 24 hours later'), true);
  assert.equal(html.includes('fuAddDays(closeDate, 7)'), false);
  assert.equal(html.includes('fuAddDays(closeDate, 30)'), false);
});

test("Don't text stops an active no-sale and resume turns it back on", () => {
  const stop = fuDontTextPatch();
  assert.equal(stop.followup_status, 'stopped');
  assert.equal(stop.followup_stopped_reason, 'Do not text');
  assert.equal(stop.followup_done, true);
  assert.equal(stop.followup_date, null);
  const resume = fuResumeTextPatch();
  assert.equal(resume.followup_status, 'active');
  assert.equal(resume.followup_stopped_reason, null);
  assert.equal(resume.followup_done, false);

  const optedOut = fuEnrollPatch('Spouse not home', '', '2026-10-01', 'leaffilter', '5555550100', 'Linda Coleman', { dontText: true });
  assert.equal(optedOut.followup_status, 'stopped');
  assert.equal(optedOut.followup_stopped_reason, 'Do not text');
  assert.equal(optedOut.followup_done, true);
  assert.equal(optedOut.followup_date, null);

  const alreadyStopped = fuEnrollPatch('No demo', '', '2026-10-01', 'leaffilter', '5555550100', 'Linda Coleman', { dontText: true });
  assert.equal(alreadyStopped.followup_stopped_reason, 'no_demo');
  assert.equal(alreadyStopped.followup_status, 'stopped');

  const hidden = fuPlan({
    status: 'not_sold',
    sales_date: '2026-10-01',
    product: 'leaffilter',
    notes: '',
    reasonLabel: 'Spouse not home',
    followup_done: true,
    followup_status: 'stopped',
    followup_stopped_reason: 'Do not text',
    is_cancelled: false
  }, [], '2026-10-02');
  assert.equal(hidden && hidden.bucket, 'done');
  assert.equal(hidden.stoppedReason, 'Do not text');

  const back = fuPlan({
    status: 'not_sold',
    sales_date: '2026-10-01',
    product: 'leaffilter',
    notes: '',
    reasonLabel: 'Spouse not home',
    followup_done: resume.followup_done,
    followup_status: resume.followup_status,
    followup_stopped_reason: resume.followup_stopped_reason,
    is_cancelled: false
  }, [], '2026-10-02');
  assert.equal(back && back.bucket, 'today');

  assert.equal(html.includes('id="ccNotDontText"'), true);
  assert.equal(html.includes('id="fuDontTextBtn"'), true);
  assert.equal(html.includes('id="fuResumeTextBtn"'), true);
  assert.equal(html.includes("Don't text "), true);
  assert.equal(html.includes('function dontTextLead'), true);
  assert.equal(html.includes('function resumeTexting'), true);
  assert.equal(html.includes('window.confirm'), true);

  const stillQueued = fuPlan({
    status: 'not_sold',
    sales_date: '2026-10-01',
    product: 'leaffilter',
    notes: '',
    reasonLabel: 'Too much',
    followup_done: false,
    followup_status: 'active',
    followup_stopped_reason: 'Do not text',
    followup_date: '2026-10-02',
    is_cancelled: false
  }, [], '2026-10-08');
  assert.equal(stillQueued.bucket, 'done');
  assert.equal(stillQueued.stoppedReason, 'Do not text');
  assert.equal(stillQueued.step, undefined);
});

test('a do-not-text customer is left out of every text list, including ones already queued', () => {
  assert.equal(fuPhoneKey({ customer_phone: '(555) 555-0100' }), '5555550100');
  assert.equal(fuPhoneKey({ phone: '15555550100' }), '5555550100');
  assert.equal(fuIsDoNotText({ followup_stopped_reason: 'Do not text' }), true);
  assert.equal(fuIsDoNotText({ plan: { stoppedReason: 'Do not text' } }), true);
  assert.equal(fuIsDoNotText({ followup_stopped_reason: 'sold' }), false);

  const dnt = {
    id: 'dnt',
    phone: '5555550100',
    followup_stopped_reason: 'Do not text',
    followup_date: '2026-10-02',
    plan: { bucket: 'done', group: 'price', stoppedReason: 'Do not text' }
  };
  const queuedReferral = {
    id: 'referral',
    customer_phone: '555-555-0100',
    plan: { bucket: 'overdue', group: 'referral', step: { key: 'referral_reminder' }, date: '2026-10-22' }
  };
  const queuedConfirm = {
    id: 'confirm',
    phone: '5555550100',
    plan: { bucket: 'today', group: 'confirm', step: { key: 'appt_confirm' }, date: '2026-10-30' }
  };
  const other = {
    id: 'other',
    phone: '5555550199',
    plan: { bucket: 'today', group: 'price', step: { key: 'day7' }, date: '2026-10-08' }
  };
  const due = fuDueTextRows([dnt, queuedReferral, queuedConfirm, other]);
  assert.deepEqual(due.map(row => row.id), ['other']);
  const soloConfirm = {
    id: 'solo-confirm',
    phone: '5555550166',
    plan: { bucket: 'today', group: 'confirm', step: { key: 'appt_confirm' }, date: '2026-11-02' }
  };
  assert.deepEqual(fuDueTextRows([other, soloConfirm]).map(row => row.id), ['other']);
  assert.deepEqual(fuFollowUpListRows([other, soloConfirm]).map(row => row.id), ['other']);

  const listed = fuFollowUpListRows([dnt, queuedReferral, queuedConfirm, other]);
  assert.deepEqual(listed.map(row => row.id).sort(), ['dnt', 'other']);

  const blocked = fuDoNotTextPhones([dnt]);
  assert.equal(leadSmsSuppressed({ followup_stopped_reason: 'Do not text', followup_date: '2026-10-02' }, blocked), true);
  assert.equal(leadSmsSuppressed({ customer_phone: '5555550100', followup_date: '2026-11-02', status: 'sold' }, blocked), true);
  assert.equal(leadSmsSuppressed({ customer_phone: '5555550199', followup_stopped_reason: 'sold' }, blocked), false);

  const resumed = fuResumeTextPatch();
  const back = fuPlan({
    status: 'not_sold',
    sales_date: '2026-10-01',
    product: 'leaffilter',
    notes: '',
    reasonLabel: 'Too much',
    followup_done: resumed.followup_done,
    followup_status: resumed.followup_status,
    followup_stopped_reason: resumed.followup_stopped_reason,
    is_cancelled: false
  }, [], '2026-10-02');
  assert.equal(back.bucket, 'today');
  assert.deepEqual(fuDueTextRows([
    { id: 'referral', phone: '5555550100', plan: queuedReferral.plan },
    { id: 'other', phone: '5555550199', plan: other.plan }
  ]).map(row => row.id).sort(), ['other', 'referral']);

  assert.equal(html.includes('fuDueTextRows(rows)'), true);
  assert.equal(html.includes('fuFollowUpListRows(rows)'), true);
  assert.equal(html.includes('leadSmsSuppressed(l, dntPhones)'), true);
  assert.equal(html.includes('leadSmsSuppressed(row,'), true);
  assert.equal(html.includes("esFollowupStoppedReason === 'Do not text'"), true);
});

const referralInstall = "Hi [First name], it's [RepName] from LeafFilter. How did the install go? I hope your new [Product] looks great! Quick favor: if you know anyone who could use it, grab the referral app here [Referral link] and share your link. You get $250 for every friend whose project over $1,000 gets installed, no limit.";
const referralReminder = "Hi [First name], [RepName] from LeafFilter. Hope you're loving your new [Product]! Quick reminder: your referral link pays you $250 for every friend whose project over $1,000 gets installed, no limit. Get the app here: [Referral link]. Fall is when neighbors notice their gutters, so it's a great time to share it.";

test('sold leads are not texted, and the old referral copy is not a template', () => {
  const templates = defaultFuTemplates();
  assert.equal(templates.referral, undefined);
  assert.equal(templates.followup.leaffilter.nextday.includes('referral'), false);

  const future = fuPlan({
    status: 'sold',
    sales_date: '2026-10-01',
    install_date: '2026-11-01',
    product: 'roofline',
    followup_done: true,
    followup_status: 'stopped',
    followup_stopped_reason: 'sold',
    is_cancelled: false
  }, [], '2026-10-22');
  assert.equal(future, null);
  assert.equal(fuReferralSteps({ install_date: '2026-11-01', sales_date: '2026-10-01' })[1].date, '2026-11-22');

  const noInstall = fuPlan({
    status: 'sold',
    sales_date: '2026-10-22',
    install_date: '',
    followup_stopped_reason: 'sold',
    followup_done: true,
    is_cancelled: false
  }, [], '2026-10-22');
  assert.equal(noInstall, null);

  const onAnchor = fuPlan({
    status: 'sold',
    sales_date: '2026-09-01',
    install_date: '2026-10-22',
    is_cancelled: false
  }, [], '2026-10-22');
  assert.equal(onAnchor, null);
  assert.equal(fuReferralSteps({ install_date: '2026-10-22', sales_date: '2026-09-01' })[1].date, '2026-11-12');

  const cancelled = fuPlan({
    status: 'sold',
    sales_date: '2026-10-01',
    install_date: '2026-11-01',
    is_cancelled: true
  }, [], '2026-10-22');
  assert.equal(cancelled, null);

  const backfilled = fuPlan({
    status: 'sold',
    sales_date: '2026-07-01',
    install_date: '2026-07-15',
    referral_backfill_on: '2026-10-25',
    followup_done: true,
    followup_status: 'stopped',
    followup_stopped_reason: 'sold',
    customer_phone: '5555550100',
    is_cancelled: false
  }, [], '2026-10-22');
  assert.equal(backfilled, null);

  const pastWithoutDate = fuPlan({
    status: 'sold',
    sales_date: '2026-07-01',
    install_date: '2026-07-15',
    is_cancelled: false,
    customer_phone: '5555550100'
  }, [], '2026-10-22');
  assert.equal(pastWithoutDate, null);

  const ancient = fuPlan({
    status: 'sold',
    sales_date: '2026-06-01',
    install_date: '2026-06-15',
    is_cancelled: false,
    customer_phone: '5555550100'
  }, [], '2026-10-22');
  assert.equal(ancient, null);

  const stopped = fuPlan({
    status: 'sold',
    sales_date: '2026-10-01',
    install_date: '2026-11-01',
    followup_status: 'stopped',
    followup_stopped_reason: 'Do not text',
    followup_done: true,
    is_cancelled: false
  }, [], '2026-10-22');
  assert.equal(stopped, null);

  const resume = fuResumeTextPatch();
  const resumed = fuPlan({
    status: 'sold',
    sales_date: '2026-10-01',
    install_date: '2026-11-01',
    followup_status: resume.followup_status,
    followup_stopped_reason: resume.followup_stopped_reason,
    followup_done: resume.followup_done,
    is_cancelled: false
  }, [], '2026-10-22');
  assert.equal(resumed, null);

  const lighting = fillFuMsg(referralInstall, 'Linda Coleman', 'Steve', 'roofline');
  assert.equal(lighting.includes('Linda'), true);
  assert.equal(lighting.includes('[First name]'), false);
  assert.equal(lighting.includes('permanent lighting'), true);
  assert.equal(lighting.includes('[Product]'), false);
  assert.equal(lighting.includes('https://gtrfl.us/TNCz3q'), false);
  assert.equal(lighting.includes('[Referral link]'), false);
  assert.equal(lighting.includes('for every friend whose project over $1,000 gets installed, no limit.'), true);
  const gutters = fillFuMsg(referralInstall, 'Linda Coleman', 'Steve', 'leaffilter');
  assert.equal(gutters.includes('LeafFilter'), true);
  assert.equal(gutters.includes('your new LeafFilter'), true);
  assert.equal(fillFuMsg('Link [Referral link].', 'Linda', 'Steve', 'leaffilter', 'https://example.com/mine'), 'Link https://example.com/mine.');
  assert.equal(fuReferralLinkValue(''), '');
  assert.equal(fuReferralLinkValue('https://example.com/mine'), 'https://example.com/mine');
  assert.equal(fillFuMsg('Hi [First name].', '   ', 'Steve'), 'Hi.');

  assert.equal(html.includes('Referral: after install'), false);
  assert.equal(html.includes('Referral: reminder'), false);
  assert.equal(html.includes('id="fuReferralLink"'), true);
  assert.equal(html.includes('function saveReferralLinkSetting'), true);
  assert.equal(html.includes(".in('status', ['not_sold', 'sold', 'pending'])"), true);

  const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '2026-10-22_referral_backfill.sql'), 'utf8');
  assert.equal(sql.includes('add column if not exists referral_backfill_on'), true);
  assert.equal(sql.includes('2026-07-01'), true);
  assert.equal(sql.includes('2026-10-22'), true);
  assert.equal(sql.includes('install_date is not null'), true);
  assert.equal(sql.includes('install_date < date'), true);
  assert.equal(/drop table/i.test(sql), false);
  assert.equal(sql.includes('DO NOT APPLY'), true);
});

test('past sold installs are staggered about five reminders a day', () => {
  const phone = '5555550100';
  const leads = [0, 1, 2, 3, 4, 5].map(i => ({
    id: 's' + i,
    status: 'sold',
    sales_date: '2026-07-' + String(i + 1).padStart(2, '0'),
    install_date: '2026-07-20',
    customer_phone: phone,
    is_cancelled: false
  }));
  leads.push({ id: 'nophone', status: 'sold', sales_date: '2026-07-01', install_date: '2026-07-20', customer_phone: '', is_cancelled: false });
  leads.push({ id: 'noinstall', status: 'sold', sales_date: '2026-07-02', install_date: '', customer_phone: phone, is_cancelled: false });
  leads.push({ id: 'early', status: 'sold', sales_date: '2026-06-15', install_date: '2026-06-20', customer_phone: phone, is_cancelled: false });
  leads.push({ id: 'cancelled', status: 'sold', sales_date: '2026-07-03', install_date: '2026-07-20', customer_phone: phone, is_cancelled: true });
  leads.push({ id: 'future', status: 'sold', sales_date: '2026-07-04', install_date: '2026-11-01', customer_phone: phone, is_cancelled: false });
  const map = fuReferralBackfillMap(leads);
  assert.deepEqual(Object.keys(map).sort(), ['s0', 's1', 's2', 's3', 's4', 's5']);
  assert.equal(map.s0, '2026-10-22');
  assert.equal(map.s4, '2026-10-22');
  assert.equal(map.s5, '2026-10-23');
  assert.equal(map.nophone, undefined);
  assert.equal(map.future, undefined);
});

test('unpaid funded commission jobs use blue text', () => {
  const commFundedTextColor = new Function(
    extractFunction(html, 'commFundedTextColor') + '\nreturn commFundedTextColor;'
  )();
  assert.equal(commFundedTextColor({ is_funded: true, commission_paid: false }), '#1565c0');
  assert.equal(commFundedTextColor({ is_funded: true, commission_paid: true }), '');
  assert.equal(commFundedTextColor({ is_funded: false, commission_paid: false }), '');
  assert.equal(commFundedTextColor(null), '');
  assert.equal(html.includes('const fundedColor = commFundedTextColor(j)'), true);
  assert.equal(html.includes('Blue = funded'), false);
  assert.equal(html.includes('Funded (being paid)'), false);
  assert.equal(html.includes('esFunded'), false);
  const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '2026-10-23_add_funded_flag.sql'), 'utf8');
  assert.equal(sql.includes('add column if not exists is_funded boolean not null default false'), true);
  assert.equal(sql.includes('add column if not exists funded_at date'), true);
  assert.equal(/drop table/i.test(sql), false);
});

test('Do not text removes the same customer from every text', () => {
  assert.equal(fuSameCustomer(
    { customer_phone: '(555) 555-0100', customer_name: 'Linda Coleman' },
    { customer_phone: '1-555-555-0100', customer_name: 'Someone Else' }
  ), true);
  assert.equal(fuSameCustomer(
    { customer_phone: '5555550100', customer_name: 'Linda Coleman' },
    { customer_phone: '5555550199', customer_name: 'Linda Coleman' }
  ), false);
  assert.equal(fuSameCustomer(
    { customer_phone: '', customer_name: '  Linda Coleman ' },
    { followup_name: 'linda coleman' }
  ), true);
  assert.equal(fuSameCustomer({ customer_name: '   ' }, { customer_name: 'Linda' }), false);

  const names = fuDoNotTextNames([
    { followup_stopped_reason: 'Do not text', customer_name: 'Linda Coleman', customer_phone: '' },
    { followup_stopped_reason: 'Do not text', customer_name: 'Pat Phone', customer_phone: '5555550100' }
  ]);
  assert.equal(names.phoneless['linda coleman'], true);
  assert.equal(names.phoneless['pat phone'], undefined);
  assert.equal(names.all['pat phone'], true);
  assert.equal(fuNameSuppressed({ customer_name: 'Linda Coleman', customer_phone: '5555550199' }, names), true);
  assert.equal(fuNameSuppressed({ customer_name: 'Pat Phone', customer_phone: '' }, names), true);
  assert.equal(fuNameSuppressed({ customer_name: 'Pat Phone', customer_phone: '5555550166' }, names), false);

  const sold = {
    status: 'sold',
    sales_date: '2026-10-01',
    install_date: '2026-11-01',
    followup_stopped_reason: 'sold',
    followup_done: true,
    is_cancelled: false
  };
  assert.equal(fuPlan(Object.assign({}, sold, {
    customer_phone: '5555550100',
    customer_name: 'Pat Phone'
  }), [], '2026-10-22', { '5555550100': true }, names), null);
  assert.equal(fuPlan(Object.assign({}, sold, {
    customer_phone: '',
    customer_name: 'Pat Phone'
  }), [], '2026-10-22', {}, names), null);
  assert.equal(fuPlan(Object.assign({}, sold, {
    customer_phone: '5555550199',
    customer_name: 'Linda Coleman'
  }), [], '2026-10-22', {}, names), null);
  const kept = fuPlan(Object.assign({}, sold, {
    customer_phone: '5555550166',
    customer_name: 'Pat Phone'
  }), [], '2026-10-22', {}, names);
  assert.equal(kept, null);

  const named = {
    id: 'named-dnt',
    customer_name: 'Linda Coleman',
    customer_phone: '',
    followup_stopped_reason: 'Do not text',
    plan: { bucket: 'done', group: 'price', stoppedReason: 'Do not text' }
  };
  const sameName = {
    id: 'same-name',
    customer_name: 'linda coleman',
    phone: '5555550144',
    plan: { bucket: 'today', group: 'price', step: { key: 'day7' }, date: '2026-10-08' }
  };
  const otherRow = {
    id: 'other',
    phone: '5555550199',
    plan: { bucket: 'today', group: 'price', step: { key: 'day7' }, date: '2026-10-08' }
  };
  assert.deepEqual(fuDueTextRows([named, sameName, otherRow]).map(row => row.id), ['other']);

  assert.equal(html.includes('They will be removed from all texts.'), true);
  assert.equal(html.includes('They will come off Text today.'), false);
  const stop = extractFunction(html, 'stopOtherTextsForCustomer');
  assert.ok(stop.indexOf('rememberDoNotText(source)') < stop.indexOf('await ensureUserId()'));
  assert.equal(stop.includes('fuSameCustomer(source, lead)'), true);
  assert.equal(stop.includes('fuDontTextPatch()'), true);
  assert.equal(stop.includes("q.eq('user_id', _userId)"), true);
  assert.equal(html.includes('await stopOtherTextsForCustomer'), true);
  const loadAppt = extractFunction(html, 'loadAppointments');
  assert.ok(loadAppt.indexOf('await ensureDoNotTextPhones()') < loadAppt.lastIndexOf('renderAppointments()'));
  assert.equal(html.includes("state === 'text' && _fuDoNotTextReady"), true);
  assert.equal(html.includes('fuApptConfirmState(a, _apptConfirmTouches[a.id] || [], today, _fuDoNotTextPhones, _fuDoNotTextNames)'), true);
});
