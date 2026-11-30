const assert = require('node:assert/strict');
const test = require('node:test');

let logic;
test.before(async () => {
  logic = await import('../flip/logic.mjs');
});

const HEADERS = [
  'SKU', 'Barcode', 'Item', 'Brand/Model', 'Category', 'Season',
  'Status (Watching / Offer pending / Bought / In storage / Listed / Sold)',
  'Listing URL', 'Seller location', 'Asking price', 'Paid',
  'Used resale value (source in Notes)', 'New retail (source in Notes)',
  'Est. profit', 'Storage location', 'Peak sell months', 'List-by date',
  'Date bought', 'Date listed', 'Sold price', 'Date sold', 'Notes', 'Grade',
  'QR code', 'Repair/parts cost', 'ROI %', 'Max buy price', 'Meets 30%?',
  'ROI rank', 'Actual profit', 'Selling fees', 'Other costs (gas/misc)',
  'Total cost', 'Net profit', 'Profit %', 'Est. profit if unsold', 'Days held',
  'QR (open row)'
];

const SEASONS = [
  { category: 'Walk-behind blower', season: 'Fall', peakMonths: 'Sep, Oct, Nov', buyMonths: 'Dec, Jan, Feb' },
  { category: 'Snow blower', season: 'Winter', peakMonths: 'Oct, Nov, Dec, Jan', buyMonths: 'Mar, Apr, May, Jun' },
  { category: 'Push mower', season: 'Spring', peakMonths: 'Mar, Apr, May, Jun', buyMonths: 'Sep, Oct, Nov' },
  { category: 'Zero-turn mower', season: 'Late winter/Spring', peakMonths: 'Feb, Mar, Apr, May', buyMonths: 'Oct, Nov, Dec, Jan' },
  { category: 'Commercial walk-behind mower', season: 'Late winter/Spring', peakMonths: 'Feb, Mar, Apr, May', buyMonths: 'Oct, Nov, Dec, Jan' }
];

test('profit is sold price minus fees, paid, and repairs', () => {
  const result = logic.instantProfit({ soldPrice: 500, fees: 25, paid: 300, repairs: 40 });
  assert.equal(result.profit, 135);
  assert.equal(result.roi, 135 / 340);
});

test('profit treats blank fees and repairs as zero and leaves ROI blank when nothing was invested', () => {
  const result = logic.instantProfit({ soldPrice: '$80', fees: '', paid: 0, repairs: null });
  assert.equal(result.profit, 80);
  assert.equal(result.roi, null);
});

test('a blank sold price has no instant profit', () => {
  assert.equal(logic.instantProfit({ soldPrice: '', fees: 10, paid: 40, repairs: 0 }), null);
});

test('sheet net profit and profit percent win when they are present, including zero', () => {
  const shown = logic.displayMoney({
    netProfit: 0,
    profitPct: 0,
    soldPrice: 500,
    fees: 0,
    paid: 100,
    repairs: 0,
    daysHeld: 12,
    estIfUnsold: 40
  });
  assert.equal(shown.profit, 0);
  assert.equal(shown.roi, 0);
  assert.equal(shown.daysHeld, 12);
  assert.equal(shown.source, 'sheet');
});

test('instant profit is used only when the sheet profit cells are blank', () => {
  const shown = logic.displayMoney({
    netProfit: '',
    profitPct: '',
    soldPrice: 500,
    fees: 25,
    paid: 300,
    repairs: 40,
    daysHeld: ''
  });
  assert.equal(shown.profit, 135);
  assert.equal(shown.roi, 135 / 340);
  assert.equal(shown.source, 'instant');
  assert.equal(shown.daysHeld, null);
});

test('unsold rows show the sheet estimate when net profit is blank', () => {
  const shown = logic.displayMoney({
    netProfit: '',
    estIfUnsold: 220,
    roi: 0.4,
    soldPrice: ''
  });
  assert.equal(shown.profit, 220);
  assert.equal(shown.roi, 0.4);
  assert.equal(shown.source, 'estimate');
});

test('headers map by name and formula columns are never writable', () => {
  const template = HEADERS.map(() => '');
  template[1] = '=IMAGE("barcode")';
  template[5] = '=VLOOKUP(1)';
  template[13] = '=L2-K2';
  template[15] = '=VLOOKUP(1)';
  template[16] = '=DATE(1,1,1)';
  template[23] = '=IMAGE("qr")';
  template[25] = '=N2/K2';
  template[26] = '=L2/(1+TargetROI)';
  template[27] = '=IF(Z2>=TargetROI,"Yes","No")';
  template[28] = '=RANK(Z2)';
  template[29] = '=T2-K2';
  template[32] = '=K2+Y2';
  template[33] = '=T2-AG2';
  template[34] = '=AH2/AG2';
  template[35] = '=L2-AG2';
  template[36] = '=TODAY()-R2';
  template[37] = '=IMAGE("row")';
  const mapped = logic.mapHeaders(HEADERS);
  assert.equal(mapped.fields.sku, 0);
  assert.equal(mapped.fields.item, 2);
  assert.equal(mapped.fields.paid, 10);
  assert.equal(mapped.fields.repair, 24);
  assert.equal(mapped.fields.fees, 30);
  assert.equal(mapped.fields.storage, 14);
  assert.equal(mapped.fields.netProfit, 33);
  assert.equal(mapped.fields.profitPct, 34);
  assert.equal(mapped.fields.estIfUnsold, 35);
  assert.equal(mapped.fields.daysHeld, 36);
  assert.equal(mapped.photoIndex, -1);
  assert.equal(mapped.appendPhoto, true);
  assert.equal(mapped.appendFees, false);

  const plan = logic.cellsToWrite({
    headers: HEADERS,
    templateRow: template,
    targetSkuFormula: '=IF(C14="","","FLP-"&TEXT(ROW()-1,"0000"))',
    rowNumber: 14,
    existingSkus: ['FLP-0001', 'FLP-0012'],
    values: {
      sku: 'NOPE',
      item: 'Scag 36" walk-behind',
      paid: 240,
      repair: 15,
      fees: 0,
      status: 'Bought',
      estProfit: 335,
      netProfit: 999,
      profitPct: 0.5,
      actualProfit: 999,
      roi: 0.9,
      daysHeld: 3,
      totalCost: 255,
      estIfUnsold: 100,
      listBy: '2027-03-01',
      peak: 'Mar',
      photo: 'flip-photos/soon.jpg'
    }
  });
  assert.equal(plan.sku.write, false);
  assert.equal(plan.sku.sku, 'FLP-0013');
  const written = Object.fromEntries(plan.cells.map((cell) => [cell.field, cell.value]));
  assert.equal(written.item, 'Scag 36" walk-behind');
  assert.equal(written.paid, 240);
  assert.equal(written.status, 'Bought');
  assert.equal(written.photo, 'flip-photos/soon.jpg');
  assert.equal(plan.photoHeader, 'Photo');
  for (const blocked of ['estProfit', 'netProfit', 'profitPct', 'actualProfit', 'roi', 'daysHeld', 'totalCost', 'estIfUnsold', 'listBy', 'peak', 'sku']) {
    assert.equal(written[blocked], undefined, blocked);
  }
  assert.deepEqual(plan.cells.map((cell) => cell.letter).sort(), ['AE', 'AM', 'C', 'G', 'K', 'Y']);
});

test('a formula in an input column is left alone', () => {
  const template = HEADERS.map(() => '');
  template[10] = '=SUM(J2)';
  const plan = logic.cellsToWrite({
    headers: HEADERS,
    templateRow: template,
    targetSkuFormula: 'FLP-0004',
    rowNumber: 5,
    existingSkus: [],
    values: { paid: 50, item: 'Pump' }
  });
  assert.equal(plan.cells.some((cell) => cell.field === 'paid'), false);
  assert.equal(plan.cells.some((cell) => cell.field === 'item'), true);
});

test('SKU follows the row formula when that cell has one', () => {
  const sku = logic.skuForAppend({
    rowNumber: 14,
    cellFormula: '=IF(C14="","","FLP-"&TEXT(ROW()-1,"0000"))',
    templateFormula: '=IF(C201="","","FLP-"&TEXT(ROW()-1,"0000"))',
    existingSkus: ['FLP-0001', 'FLP-0012']
  });
  assert.equal(sku.write, false);
  assert.equal(sku.sku, 'FLP-0013');
});

test('a later row still gets a written SKU when only the template row has the formula', () => {
  const template = HEADERS.map(() => '');
  template[0] = '=IF(C201="","","FLP-"&TEXT(ROW()-1,"0000"))';
  template[13] = '=L201-K201';
  const plan = logic.cellsToWrite({
    headers: HEADERS,
    templateRow: template,
    targetSkuFormula: '',
    rowNumber: 202,
    existingSkus: ['FLP-0001'],
    values: { item: 'Pump', paid: 40, status: 'Bought' }
  });
  assert.equal(plan.sku.write, true);
  assert.equal(plan.sku.sku, 'FLP-0201');
  assert.equal(plan.cells.find((cell) => cell.field === 'sku').value, 'FLP-0201');
  assert.equal(plan.cells.some((cell) => cell.field === 'estProfit'), false);
});

test('SKU is written past the formula rows using the same pattern', () => {
  const sku = logic.skuForAppend({
    rowNumber: 202,
    cellFormula: '',
    templateFormula: '=IF(C201="","","FLP-"&TEXT(ROW()-1,"0000"))',
    existingSkus: ['FLP-0001']
  });
  assert.deepEqual(sku, { write: true, sku: 'FLP-0201' });
});

test('SKU falls forward from existing values when the sheet has no formula', () => {
  const sku = logic.skuForAppend({
    rowNumber: 8,
    cellFormula: '',
    templateFormula: '',
    existingSkus: ['FLP-0001', 'note', 'FLP-0009', '']
  });
  assert.deepEqual(sku, { write: true, sku: 'FLP-0010' });
});

test('the first SKU on an empty sheet is FLP-0001', () => {
  const sku = logic.skuForAppend({
    rowNumber: 2,
    cellFormula: '',
    templateFormula: '',
    existingSkus: []
  });
  assert.deepEqual(sku, { write: true, sku: 'FLP-0001' });
});

test('new items go on the first row after the last item', () => {
  assert.equal(logic.nextAppendRow([{ row: 2, item: 'Blower' }, { row: 13, item: 'Vac' }, { row: 14, item: '' }]), 14);
  assert.equal(logic.nextAppendRow([]), 2);
});

test('a repair adds onto the current repair cost and keeps the old note', () => {
  assert.equal(logic.addRepairCost(25, '$10'), 35);
  assert.equal(logic.addRepairCost('', 18), 18);
  const note = logic.appendRepairNote('Carb was dirty', { cost: 10, note: 'New plug', date: '2026-11-30' });
  assert.match(note, /^Carb was dirty\nRepair 2026-11-30: \$10 — New plug$/);
});

test('a scan accepts the item URL or a bare SKU', () => {
  assert.equal(logic.skuFromScan('https://sales-tracker-lf.vercel.app/flip/item?sku=FLP-0004'), 'FLP-0004');
  assert.equal(logic.skuFromScan('FLP-0012'), 'FLP-0012');
  assert.equal(logic.skuFromScan('https://example.com/flip/item?sku=flp-0002'), 'flp-0002');
  assert.equal(logic.skuFromScan('not a code'), null);
});

test('item links stay on the production item URL', () => {
  assert.equal(
    logic.itemUrl('FLP-0001'),
    'https://sales-tracker-lf.vercel.app/flip/item?sku=FLP-0001'
  );
});

test('max buy is the target margin after fees and repairs, rounded down to $5', () => {
  const plain = logic.maxBuy({ resale: 400, fees: 0, repairs: 0, target: 0.3 });
  assert.equal(plain.price, 305);
  assert.equal(plain.feesAssumedZero, false);

  const withCosts = logic.maxBuy({ resale: 500, fees: 30, repairs: 20, target: 0.3 });
  assert.equal(withCosts.price, 340);

  const assumed = logic.maxBuy({ resale: 400, fees: null, repairs: 0, target: '30%' });
  assert.equal(assumed.price, 305);
  assert.equal(assumed.feesAssumedZero, true);

  assert.equal(logic.maxBuy({ resale: null, fees: 0, repairs: 0, target: 0.3 }).price, null);
  assert.equal(logic.maxBuy({ resale: 4, fees: 0, repairs: 0, target: 0.3 }).price, 0);
});

test('a deal meets the target when asking is at or under max buy', () => {
  const under = logic.dealMargin({ asking: 300, usedValue: 400, fees: 0, repairs: 0, target: 0.3 });
  assert.equal(under.meets, true);
  assert.equal(under.maxBuy, 305);
  const over = logic.dealMargin({ asking: 310, usedValue: 400, fees: 0, repairs: 0, target: 0.3 });
  assert.equal(over.meets, false);
  assert.equal(over.maxBuy, 305);
});

test('margin can fall back to numeric est. profit when resale is blank', () => {
  const good = logic.dealMargin({ asking: 300, usedValue: '', estProfit: 100, target: 0.3 });
  assert.equal(good.meets, true);
  const bad = logic.dealMargin({ asking: 300, usedValue: 'needs a look', estProfit: 50, target: 0.3 });
  assert.equal(bad.meets, false);
});

test('deals are labeled with the sell season from the item or category', () => {
  const snow = logic.matchSeason('Ariens 1128 snow blower', '', SEASONS);
  assert.equal(snow.label, 'Buy now, sell in Winter');
  assert.equal(snow.category, 'Snow blower');

  const scag = logic.matchSeason('Scag 36" walk-behind', '', SEASONS);
  assert.equal(scag.label, 'Buy now, sell in Late winter/Spring');
  assert.equal(scag.category, 'Commercial walk-behind mower');

  const blower = logic.matchSeason('Little Wonder walk-behind blower', '', SEASONS);
  assert.equal(blower.category, 'Walk-behind blower');
  assert.equal(blower.label, 'Buy now, sell in Fall');

  const byCategory = logic.matchSeason('green machine', 'Zero-turn mower', SEASONS);
  assert.equal(byCategory.label, 'Buy now, sell in Late winter/Spring');
  assert.equal(logic.matchSeason('mystery box', '', SEASONS), null);
});

test('deals rank by est. profit without changing the sheet order', () => {
  const rows = [
    { row: 2, item: 'Low', estProfit: 10 },
    { row: 3, item: 'Best', estProfit: '$335' },
    { row: 4, item: 'Words', estProfit: 'About $205 if it runs' },
    { row: 5, item: 'Blank', estProfit: '' }
  ];
  const ranked = logic.rankDeals(rows);
  assert.deepEqual(ranked.map((row) => row.item), ['Best', 'Words', 'Low', 'Blank']);
  assert.equal(rows[0].item, 'Low');
});

test('list soon keeps owned items whose list-by date or peak month is close', () => {
  const items = [
    { sku: 'FLP-0001', item: 'Blower', status: 'Bought', listBy: '2026-12-10', peak: 'Sep, Oct, Nov' },
    { sku: 'FLP-0002', item: 'Sold one', status: 'Sold', listBy: '2026-12-01', peak: 'Dec' },
    { sku: 'FLP-0003', item: 'Watching', status: 'Watching', listBy: '2026-12-01', peak: 'Dec' },
    { sku: 'FLP-0004', item: 'Mower', status: 'In storage', listBy: '2027-03-01', peak: 'Dec, Jan' },
    { sku: 'FLP-0005', item: 'Listed', status: 'Listed', listBy: '2026-12-01', peak: 'Dec' }
  ];
  const soon = logic.listSoon(items, '2026-11-30');
  assert.deepEqual(soon.map((item) => item.sku), ['FLP-0001', 'FLP-0004']);
});

test('this month counts sold profit dated this month', () => {
  const total = logic.profitThisMonth([
    { status: 'Sold', soldDate: '2026-11-02', netProfit: 400, soldPrice: 1, paid: 1 },
    { status: 'Sold', soldDate: '2026-10-02', netProfit: 900, soldPrice: 1, paid: 1 },
    { status: 'Sold', soldDate: '2026-11-20', netProfit: '', soldPrice: 200, fees: 0, paid: 50, repairs: 0 }
  ], '2026-11-30');
  assert.equal(total, 550);
});

test('settings read the target, a monthly goal, and expected fees', () => {
  const parsed = logic.parseSettings([
    ['Setting', 'Value'],
    ['Target ROI', '30%'],
    ['Monthly goal', '$3,000'],
    ['Expected selling fees', 25]
  ]);
  assert.equal(parsed.targetRoi, 0.3);
  assert.equal(parsed.monthlyGoal, 3000);
  assert.equal(parsed.expectedFees, 25);
  const missing = logic.parseSettings([['Setting', 'Value'], ['Target ROI', 0.3]]);
  assert.equal(missing.monthlyGoal, null);
  assert.equal(missing.expectedFees, null);
  assert.equal(logic.monthlyGoal(missing, null), 3000);
  assert.equal(logic.monthlyGoal(missing, '2500'), 2500);
  assert.equal(logic.monthlyGoal(parsed, '2500'), 3000);
});

test('quiet hours block sends, and deal scans run only on the 3-hour marks', () => {
  const morning = logic.cronPlan(new Date('2026-11-30T13:15:00Z'));
  assert.equal(morning.quiet, false);
  assert.equal(morning.sendDeals, true);
  assert.equal(morning.sendListBy, true);
  assert.equal(morning.day, '2026-11-30');

  const midday = logic.cronPlan(new Date('2026-11-30T16:15:00Z'));
  assert.equal(midday.sendDeals, true);
  assert.equal(midday.sendListBy, false);

  const eveningScan = logic.cronPlan(new Date('2026-12-01T01:15:00Z'));
  assert.equal(eveningScan.hour, 20);
  assert.equal(eveningScan.sendDeals, true);
  assert.equal(eveningScan.quiet, false);

  const quietNight = logic.cronPlan(new Date('2026-12-01T02:00:00Z'));
  assert.equal(quietNight.quiet, true);
  assert.equal(quietNight.sendDeals, false);
  assert.equal(quietNight.sendListBy, false);

  const beforeEight = logic.cronPlan(new Date('2026-11-30T12:30:00Z'));
  assert.equal(beforeEight.hour, 7);
  assert.equal(beforeEight.quiet, true);

  const summer = logic.cronPlan(new Date('2026-07-15T12:15:00Z'));
  assert.equal(summer.hour, 8);
  assert.equal(summer.sendListBy, true);

  const summerDaily = logic.cronPlan(new Date('2026-07-15T13:15:00Z'));
  assert.equal(summerDaily.hour, 9);
  assert.equal(summerDaily.sendDeals, true);
  assert.equal(summerDaily.sendListBy, true);
});

test('strong deals are notified once, and the first run only remembers what is already there', () => {
  const deals = [
    { row: 2, item: 'Scag 36" walk-behind', asking: 300, usedValue: 575, suggestedOffer: 240, estProfit: 335, status: 'Watching' },
    { row: 3, item: 'Tired mower', asking: 450, usedValue: 400, suggestedOffer: 300, estProfit: -50, status: 'Watching' },
    { row: 4, item: 'Already bought', asking: 100, usedValue: 400, estProfit: 200, status: 'Bought' }
  ];
  const first = logic.selectDealAlerts({
    deals,
    target: 0.3,
    expectedFees: null,
    notifiedKeys: [],
    seeded: false
  });
  assert.deepEqual(first.send, []);
  assert.deepEqual(first.seed, ['deal:2']);

  const next = logic.selectDealAlerts({
    deals: deals.concat({
      row: 9,
      item: 'Scag 32" walk-behind',
      asking: 450,
      usedValue: 700,
      suggestedOffer: 360,
      estProfit: 240,
      status: 'Watching'
    }),
    target: 0.3,
    expectedFees: 0,
    notifiedKeys: ['deal:2'],
    seeded: true
  });
  assert.deepEqual(next.seed, []);
  assert.equal(next.send.length, 1);
  assert.equal(next.send[0].key, 'deal:9');
  assert.equal(next.send[0].body, 'Strong deal: Scag 32" walk-behind, offer $360, ~$240 profit');
  assert.equal(next.send[0].path, '/flip/deals');

  const again = logic.selectDealAlerts({
    deals,
    target: 0.3,
    expectedFees: 0,
    notifiedKeys: ['deal:2', 'deal:9'],
    seeded: true
  });
  assert.deepEqual(again.send, []);
});

test('list-by reminders go out once per item per morning and skip listed or sold', () => {
  const items = [
    { sku: 'FLP-0008', item: 'Ariens snow blower', status: 'Bought', listBy: '2026-11-30' },
    { sku: 'FLP-0009', item: 'Future mower', status: 'In storage', listBy: '2026-12-02' },
    { sku: 'FLP-0010', item: 'On the market', status: 'Listed', listBy: '2026-11-01' },
    { sku: 'FLP-0011', item: 'Done', status: 'Sold', listBy: '2026-11-01' },
    { sku: 'FLP-0012', item: 'Still watching', status: 'Watching', listBy: '2026-11-01' }
  ];
  const due = logic.selectListByAlerts({ items, today: '2026-11-30', notifiedKeys: [] });
  assert.deepEqual(due.map((alert) => alert.key), ['listby:FLP-0008:2026-11-30']);
  assert.equal(due[0].path, '/flip/item?sku=FLP-0008');

  const repeat = logic.selectListByAlerts({
    items,
    today: '2026-11-30',
    notifiedKeys: ['listby:FLP-0008:2026-11-30']
  });
  assert.deepEqual(repeat, []);

  const nextDay = logic.selectListByAlerts({
    items,
    today: '2026-12-01',
    notifiedKeys: ['listby:FLP-0008:2026-11-30']
  });
  assert.equal(nextDay.length, 1);
  assert.equal(nextDay[0].key, 'listby:FLP-0008:2026-12-01');
});

test('notification toggles and quiet hours decide what a phone receives', () => {
  const plan = { sendDeals: true, sendListBy: true, quiet: false };
  const deals = [{ key: 'deal:9', body: 'Strong deal' }];
  const lists = [{ key: 'listby:FLP-0008:2026-11-30', body: 'List it' }];
  assert.deepEqual(
    logic.alertsForSubscription(plan, { dealsEnabled: false, listByEnabled: true, dealAlerts: deals, listAlerts: lists }).map((row) => row.key),
    ['listby:FLP-0008:2026-11-30']
  );
  assert.deepEqual(
    logic.alertsForSubscription(
      { sendDeals: false, sendListBy: false, quiet: true },
      { dealsEnabled: true, listByEnabled: true, dealAlerts: deals, listAlerts: lists }
    ),
    []
  );
});

test('only Steve can open Flip unless an email list is set', () => {
  assert.equal(logic.userMayUseFlip({ email: 'a@example.com', firstName: 'Steve', allowedEmails: '' }), true);
  assert.equal(logic.userMayUseFlip({ email: 'a@example.com', firstName: 'Anton', allowedEmails: '' }), false);
  assert.equal(logic.userMayUseFlip({ email: 'Anton@example.com', firstName: 'Anton', allowedEmails: 'steve@example.com, anton@example.com' }), true);
  assert.equal(logic.userMayUseFlip({ email: 'other@example.com', firstName: 'Steve', allowedEmails: 'steve@example.com' }), false);
});

test('sheet dates and percents read as plain values', () => {
  assert.equal(logic.sheetsSerialToISO(45292), '2024-01-01');
  assert.equal(logic.parseRoi('30%'), 0.3);
  assert.equal(logic.parseRoi(0.3), 0.3);
  assert.equal(logic.parseRoi(30), 0.3);
});

function steveAuth() {
  return async () => ({ user: { id: 'steve', email: 'steve@example.com' }, token: 'token' });
}

function sheetBook() {
  const template = HEADERS.map(() => '');
  template[13] = '=L2-K2';
  template[29] = '=T2-K2';
  template[33] = '=T2-AG2';
  template[0] = '=IF(C2="","","FLP-"&TEXT(ROW()-1,"0000"))';
  const row = HEADERS.map(() => '');
  row[0] = 'FLP-0001';
  row[2] = 'Old blower';
  row[6] = 'Watching';
  return {
    headers: HEADERS,
    rows: [row],
    template,
    skuFormulas: ['FLP-0001', '=IF(C3="","","FLP-"&TEXT(ROW()-1,"0000"))'],
    deals: [[
      'Date found', 'Item', 'Listing URL', 'Location', 'Asking',
      'Used value (source)', 'New retail (source)', 'Suggested offer',
      'Est. profit', 'Verdict', 'Status'
    ], ['2026-11-30', 'Scag 36" walk-behind', 'https://example.com/scag', 'Howell', 300, 575, '', 240, 335, 'GOOD', 'Watching']],
    settingsRows: [['Setting', 'Value'], ['Target ROI', 0.3]],
    seasonRows: [['Category', 'Season'], ['Snow blower', 'Winter']],
    summaryRows: [['Metric', 'Value'], ['Total net profit', 0]]
  };
}

function fakeSheets(book) {
  const writes = [];
  return {
    writes,
    configured: () => true,
    email: () => 'robot@example.com',
    async batchGet(id, ranges, render) {
      if (render === 'FORMULA') {
        return [
          [['SKU']].concat(book.skuFormulas.map((formula) => [formula])),
          [book.template],
          [book.template]
        ];
      }
      if (ranges.length === 1) {
        const saved = HEADERS.map(() => '');
        saved[0] = 'FLP-0002';
        saved[2] = 'Pump';
        saved[6] = 'Bought';
        saved[10] = 40;
        return [[saved]];
      }
      return [
        [book.headers].concat(book.rows),
        book.deals,
        book.settingsRows,
        book.seasonRows,
        book.summaryRows
      ];
    },
    async batchUpdate(id, data) {
      writes.push(...data);
      return {};
    }
  };
}

test('flip api asks for the sales tracker sign-in', async () => {
  const { handleFlip } = await import('../api/flip.mjs');
  const res = await handleFlip(new Request('https://sales-tracker-lf.vercel.app/api/flip'), {
    requireUser: async () => ({ user: null, response: Response.json({ error: 'Sign in required' }, { status: 401 }) })
  });
  assert.equal(res.status, 401);
});

test('a buy appends input cells and leaves formula columns alone', async () => {
  const { handleFlip } = await import('../api/flip.mjs');
  const book = sheetBook();
  const sheets = fakeSheets(book);
  const res = await handleFlip(new Request('https://sales-tracker-lf.vercel.app/api/flip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'buy', item: 'Pump', paid: 40, storage: 'Barn' })
  }), {
    requireUser: steveAuth(),
    env: { FLIP_ALLOWED_EMAILS: '' },
    sheets,
    store: {
      configured: () => false,
      firstName: async () => 'Steve',
      signPhoto: async () => ''
    }
  });
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.sku, 'FLP-0002');
  const ranges = sheets.writes.map((entry) => entry.range);
  assert.ok(ranges.includes('Inventory!C3'));
  assert.ok(ranges.includes('Inventory!K3'));
  assert.equal(ranges.includes('Inventory!A3'), false);
  for (const blocked of ['N', 'Z', 'AD', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL']) {
    assert.equal(ranges.some((range) => range.endsWith('!' + blocked + '3')), false, blocked);
  }
});

test('the notifier stays quiet overnight and sends a new strong deal once', async () => {
  const { handleCron } = await import('../api/flip-cron.mjs');
  const quiet = await handleCron(new Request('https://sales-tracker-lf.vercel.app/api/flip-cron', {
    headers: { authorization: 'Bearer secret' }
  }), {
    env: { CRON_SECRET: 'secret', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' },
    now: () => new Date('2026-12-01T02:00:00Z')
  });
  assert.equal(quiet.status, 200);
  assert.equal((await quiet.json()).skipped, 'quiet');

  const book = sheetBook();
  const sent = [];
  const marked = [];
  let subscriptions = [{
    endpoint: 'https://push.example/1',
    p256dh: 'p',
    auth: 'a',
    deals_enabled: true,
    list_by_enabled: false
  }];
  const store = {
    sentKeys: async () => ({ keys: [], seeded: true }),
    markSent: async (rows) => { marked.push(...rows); },
    listSubscriptions: async () => subscriptions,
    deleteSubscription: async () => { subscriptions = []; }
  };
  const day = await handleCron(new Request('https://sales-tracker-lf.vercel.app/api/flip-cron', {
    headers: { authorization: 'Bearer secret' }
  }), {
    env: { CRON_SECRET: 'secret', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' },
    now: () => new Date('2026-11-30T16:15:00Z'),
    book: {
      headers: book.headers,
      inventoryRows: book.rows,
      deals: book.deals,
      settings: { targetRoi: 0.3, monthlyGoal: null, expectedFees: null },
      seasons: [],
      skuFormulas: [],
      template: [],
      metrics: {}
    },
    store,
    send: async (sub, alert) => { sent.push(alert.body); }
  });
  const payload = await day.json();
  assert.equal(day.status, 200, JSON.stringify(payload));
  assert.deepEqual(sent, ['Strong deal: Scag 36" walk-behind, offer $240, ~$335 profit']);
  assert.deepEqual(marked, [{ kind: 'deal', dedupe_key: 'deal:2' }]);

  marked.length = 0;
  sent.length = 0;
  store.sentKeys = async () => ({ keys: ['deal:2'], seeded: true });
  const again = await handleCron(new Request('https://sales-tracker-lf.vercel.app/api/flip-cron', {
    headers: { authorization: 'Bearer secret' }
  }), {
    env: { CRON_SECRET: 'secret', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' },
    now: () => new Date('2026-11-30T16:15:00Z'),
    book: {
      headers: book.headers,
      inventoryRows: book.rows,
      deals: book.deals,
      settings: { targetRoi: 0.3, monthlyGoal: null, expectedFees: null },
      seasons: [],
      skuFormulas: [],
      template: [],
      metrics: {}
    },
    store,
    send: async (sub, alert) => { sent.push(alert.body); }
  });
  assert.equal((await again.json()).sent, 0);
  assert.deepEqual(sent, []);
});
