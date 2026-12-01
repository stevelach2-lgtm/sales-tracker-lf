// Pure rules for Flip Tracker. No network, no secrets.
// The browser and the Vercel functions both import this file.

export const PRODUCTION_ORIGIN = 'https://sales-tracker-lf.vercel.app';
export const ITEM_PATH = '/flip/item';
export const DEALS_PATH = '/flip/deals';
export const DEFAULT_SHEET_ID = '1nISePogowMnjJoYC1bKcEgx6XD4JiBHzRn2QQNfaops';
export const DEFAULT_MONTHLY_GOAL = 3000;
export const DEFAULT_TARGET_ROI = 0.3;
export const TIME_ZONE = 'America/New_York';
export const DEAL_SCAN_HOURS = [8, 11, 14, 17, 20];
export const PHOTO_HEADER = 'Photo';

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12
};

const FIELD_ALIASES = [
  ['estIfUnsold', ['est profit if unsold', 'estimated profit if unsold']],
  ['netProfit', ['net profit']],
  ['profitPct', ['profit percent']],
  ['actualProfit', ['actual profit']],
  ['estProfit', ['est profit', 'estimated profit']],
  ['daysHeld', ['days held']],
  ['totalCost', ['total cost']],
  ['maxBuyPrice', ['max buy price', 'max i should pay']],
  ['meetsTarget', ['meets 30']],
  ['roiRank', ['roi rank']],
  ['qrOpen', ['qr open row']],
  ['qrCode', ['qr code']],
  ['repair', ['repair parts cost', 'repair cost', 'repairs']],
  ['other', ['other costs']],
  ['fees', ['selling fees', 'fees']],
  ['soldPrice', ['sold price']],
  ['soldDate', ['date sold']],
  ['listedDate', ['date listed']],
  ['boughtDate', ['date bought']],
  ['listBy', ['list by date']],
  ['peak', ['peak sell months']],
  ['usedValue', ['used resale value', 'used value']],
  ['newRetail', ['new retail']],
  ['asking', ['asking price', 'asking']],
  ['storage', ['storage location', 'storage spot', 'storage']],
  ['sellerLocation', ['seller location']],
  ['listingUrl', ['listing url']],
  ['paid', ['paid', 'price paid']],
  ['status', ['status']],
  ['category', ['category']],
  ['brand', ['brand model', 'brand']],
  ['barcode', ['barcode', 'code 128 barcode']],
  ['notes', ['notes']],
  ['grade', ['grade']],
  ['season', ['season']],
  ['photo', ['photo', 'photo url', 'picture']],
  ['roi', ['roi percent', 'roi']],
  ['item', ['item']],
  ['sku', ['sku']]
];

const COMPUTED_FIELDS = new Set([
  'estIfUnsold', 'netProfit', 'profitPct', 'actualProfit', 'estProfit',
  'daysHeld', 'totalCost', 'maxBuyPrice', 'meetsTarget', 'roiRank',
  'qrOpen', 'qrCode', 'listBy', 'peak', 'barcode', 'season', 'roi'
]);

const INPUT_FIELDS = [
  'item', 'brand', 'category', 'status', 'listingUrl', 'sellerLocation',
  'asking', 'paid', 'usedValue', 'newRetail', 'storage', 'boughtDate',
  'listedDate', 'soldPrice', 'soldDate', 'notes', 'grade', 'repair',
  'fees', 'other', 'photo'
];

export function normalizeHeader(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/%/g, ' percent ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function money(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text);
  const cleaned = text.replace(/[$,\s]/g, '').replace(/[()]/g, '');
  if (!cleaned || cleaned === '-' || /[a-z]/i.test(cleaned)) return null;
  const number = Number(cleaned);
  if (!Number.isFinite(number)) return null;
  return negative ? -Math.abs(number) : number;
}

export function looseMoney(value) {
  const direct = money(value);
  if (direct != null) return direct;
  const match = String(value || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
}

export function parseRoi(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    if (value > 1 && value <= 100) return value / 100;
    return value;
  }
  const text = String(value).trim();
  if (!text) return null;
  if (text.endsWith('%')) {
    const number = Number(text.slice(0, -1).replace(/[$,\s]/g, ''));
    return Number.isFinite(number) ? number / 100 : null;
  }
  return parseRoi(money(text));
}

export function sheetsSerialToISO(serial) {
  if (typeof serial !== 'number' || !Number.isFinite(serial)) return null;
  const whole = Math.floor(serial);
  const ms = Date.UTC(1899, 11, 30) + whole * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function asDateISO(value) {
  if (value == null || value === '') return '';
  if (typeof value === 'number') return sheetsSerialToISO(value) || '';
  const text = String(value).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (us) return us[3] + '-' + us[1].padStart(2, '0') + '-' + us[2].padStart(2, '0');
  return '';
}

export function isFormula(value) {
  return typeof value === 'string' && value.trim().startsWith('=');
}

export function columnLetter(index) {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

export function mapHeaders(headers) {
  const normalized = (headers || []).map(normalizeHeader);
  const fields = {};
  normalized.forEach((name, index) => {
    if (!name) return;
    for (const [field, aliases] of FIELD_ALIASES) {
      if (fields[field] != null) continue;
      if (aliases.some((alias) => name === alias || name.startsWith(alias + ' '))) {
        fields[field] = index;
        break;
      }
    }
  });
  const photoIndex = fields.photo == null ? -1 : fields.photo;
  return {
    fields,
    photoIndex,
    appendPhoto: photoIndex < 0,
    appendFees: fields.fees == null
  };
}

export function instantProfit({ soldPrice, fees, paid, repairs } = {}) {
  const sold = money(soldPrice);
  if (sold == null) return null;
  const fee = money(fees) || 0;
  const costPaid = money(paid) || 0;
  const repair = money(repairs) || 0;
  const profit = sold - fee - costPaid - repair;
  const basis = costPaid + repair;
  return {
    profit,
    roi: basis > 0 ? profit / basis : null,
    basis
  };
}

export function displayMoney(item = {}) {
  const net = money(item.netProfit);
  const pct = item.profitPct === 0 || item.profitPct === '0' ? 0 : money(item.profitPct);
  const days = money(item.daysHeld);
  if (net != null) {
    return { profit: net, roi: pct, daysHeld: days, source: 'sheet' };
  }
  const instant = instantProfit(item);
  if (instant) {
    return { profit: instant.profit, roi: instant.roi, daysHeld: days, source: 'instant' };
  }
  const estimate = money(item.estIfUnsold);
  const estProfit = money(item.estProfit);
  const roi = money(item.roi);
  if (estimate != null) return { profit: estimate, roi, daysHeld: days, source: 'estimate' };
  if (estProfit != null) return { profit: estProfit, roi, daysHeld: days, source: 'estimate' };
  return { profit: null, roi: null, daysHeld: days, source: 'none' };
}

function skuPatternFromFormula(formula) {
  const match = /"([A-Za-z]+-?)"\s*&\s*TEXT\(\s*ROW\(\)\s*-\s*(\d+)\s*,\s*"(\d+)"\s*\)/i.exec(String(formula || ''));
  if (!match) return null;
  return { prefix: match[1], rowOffset: Number(match[2]), width: match[3].length };
}

function parseSku(value) {
  const match = /^([A-Za-z]+-?)(\d+)$/.exec(String(value || '').trim());
  if (!match) return null;
  return { prefix: match[1], number: Number(match[2]), width: match[2].length };
}

export function skuForAppend({ rowNumber, cellFormula, templateFormula, existingSkus } = {}) {
  const formula = String(cellFormula || '');
  const pattern = skuPatternFromFormula(formula) || skuPatternFromFormula(templateFormula);
  if (formula.trim().startsWith('=')) {
    const sku = pattern
      ? pattern.prefix + String(rowNumber - pattern.rowOffset).padStart(pattern.width, '0')
      : null;
    return { write: false, sku };
  }
  if (pattern) {
    return {
      write: true,
      sku: pattern.prefix + String(rowNumber - pattern.rowOffset).padStart(pattern.width, '0')
    };
  }
  const parsed = (existingSkus || []).map(parseSku).filter(Boolean);
  if (!parsed.length) {
    const width = 4;
    const number = Math.max(1, (rowNumber || 2) - 1);
    return { write: true, sku: 'FLP-' + String(number).padStart(width, '0') };
  }
  const prefix = parsed[0].prefix;
  const width = Math.max(...parsed.map((row) => row.width));
  const next = Math.max(...parsed.map((row) => row.number)) + 1;
  return { write: true, sku: prefix + String(next).padStart(width, '0') };
}

export function nextAppendRow(items) {
  let last = 1;
  for (const item of items || []) {
    if (String(item.item || '').trim() && item.row > last) last = item.row;
  }
  return last + 1;
}

export function cellsToWrite({
  headers,
  templateRow,
  targetSkuFormula,
  rowNumber,
  existingSkus,
  values
} = {}) {
  const mapped = mapHeaders(headers);
  const template = templateRow || [];
  const sku = skuForAppend({
    rowNumber,
    cellFormula: targetSkuFormula,
    templateFormula: template[mapped.fields.sku] || '',
    existingSkus
  });
  const cells = [];
  const input = values || {};
  if (sku.write && mapped.fields.sku != null && !isFormula(targetSkuFormula)) {
    cells.push(cell(mapped.fields.sku, 'sku', sku.sku));
  }
  for (const field of INPUT_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(input, field)) continue;
    const index = mapped.fields[field];
    if (index == null) continue;
    if (COMPUTED_FIELDS.has(field)) continue;
    if (isFormula(template[index])) continue;
    const value = input[field];
    if (value == null || value === '') continue;
    cells.push(cell(index, field, value));
  }
  let photoHeader = null;
  if (mapped.appendPhoto && input.photo) {
    const index = (headers || []).length;
    photoHeader = PHOTO_HEADER;
    cells.push(cell(index, 'photo', input.photo));
  }
  return { sku, cells, photoHeader, mapped };
}

function cell(index, field, value) {
  return { index, field, value, letter: columnLetter(index) };
}

export function addRepairCost(current, add) {
  return (money(current) || 0) + (money(add) || 0);
}

export function appendRepairNote(existing, { cost, note, date } = {}) {
  const amount = money(cost) || 0;
  const extra = note ? ' — ' + String(note).trim() : '';
  const line = 'Repair ' + (date || '') + ': $' + amount + extra;
  const prior = String(existing || '').trim();
  return prior ? prior + '\n' + line : line;
}

export function skuFromScan(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const sku = url.searchParams.get('sku');
    if (sku && sku.trim()) return sku.trim();
  } catch (error) {
    // Not a URL. A bare SKU is still useful.
  }
  if (/^[A-Za-z]+-?\d+$/.test(raw)) return raw;
  return null;
}

export function itemUrl(sku) {
  return PRODUCTION_ORIGIN + ITEM_PATH + '?sku=' + encodeURIComponent(sku);
}

export function dealsUrl() {
  return PRODUCTION_ORIGIN + DEALS_PATH;
}

export function maxBuy({ resale, fees, repairs, target } = {}) {
  const resaleN = money(resale);
  const feeN = money(fees);
  const feesAssumedZero = feeN == null;
  if (resaleN == null) return { price: null, feesAssumedZero };
  const targetN = parseRoi(target);
  if (targetN == null) return { price: null, feesAssumedZero };
  const raw = (resaleN - (feeN || 0)) / (1 + targetN) - (money(repairs) || 0);
  if (!Number.isFinite(raw)) return { price: null, feesAssumedZero };
  return { price: Math.floor(raw / 5) * 5, feesAssumedZero };
}

export function dealMargin({ asking, usedValue, fees, repairs, estProfit, target } = {}) {
  const quote = maxBuy({ resale: usedValue, fees, repairs, target });
  const askingN = money(asking);
  if (quote.price != null && askingN != null) {
    return { meets: askingN <= quote.price, maxBuy: quote.price, feesAssumedZero: quote.feesAssumedZero };
  }
  const profit = money(estProfit);
  if (profit != null && askingN != null && askingN > 0) {
    return { meets: profit / askingN >= (parseRoi(target) || 0), maxBuy: quote.price, feesAssumedZero: quote.feesAssumedZero };
  }
  return { meets: false, maxBuy: quote.price, feesAssumedZero: quote.feesAssumedZero };
}

function seasonLabel(row) {
  if (!row) return null;
  const name = String(row.season || '').trim();
  if (!name) return null;
  return {
    category: row.category,
    season: name,
    label: 'Buy now, sell in ' + name
  };
}

function haystack(value) {
  return normalizeHeader(value).replace(/-/g, ' ');
}

export function matchSeason(itemText, categoryText, seasons) {
  const rows = seasons || [];
  const explicit = haystack(categoryText);
  if (explicit) {
    const found = rows.find((row) => haystack(row.category) === explicit);
    if (found) return seasonLabel(found);
  }
  const hay = haystack(itemText + ' ' + (categoryText || ''));
  if (!hay) return null;
  let best = null;
  let bestScore = 0;
  for (const row of rows) {
    const name = haystack(row.category);
    const tokens = name.split(' ').filter(Boolean);
    if (!tokens.length) continue;
    let score = 0;
    if (hay.includes(name)) score = 100 + name.length;
    else {
      const nouns = tokens.filter((token) => (
        ['blower', 'mower', 'vacuum', 'vac', 'loader', 'generator', 'washer', 'chainsaw', 'trimmer', 'tiller', 'snow', 'ac'].includes(token)
      ));
      if (nouns.length && !nouns.every((token) => hay.includes(token))) score = 0;
      else {
        const present = tokens.filter((token) => hay.includes(token));
        if (present.length) score = present.reduce((sum, token) => sum + token.length, 0);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = row;
    }
  }
  if (best) return seasonLabel(best);
  if (hay.includes('walk') && hay.includes('behind') && !hay.includes('blower') && !hay.includes('vac')) {
    const mower = rows.find((row) => haystack(row.category) === 'commercial walk behind mower')
      || rows.find((row) => haystack(row.category).includes('walk') && haystack(row.category).includes('mower'));
    return seasonLabel(mower);
  }
  return null;
}

export function rankDeals(deals) {
  return (deals || []).slice().sort((a, b) => {
    const left = looseMoney(a.estProfit);
    const right = looseMoney(b.estProfit);
    if (left == null && right == null) return a.row - b.row;
    if (left == null) return 1;
    if (right == null) return -1;
    if (right !== left) return right - left;
    return a.row - b.row;
  });
}

function owns(item) {
  const status = normalizeHeader(item && item.status);
  return status === 'bought' || status === 'in storage' || status === 'repairing';
}

export function listSoon(items, today) {
  const day = String(today || '');
  const month = Number(day.slice(5, 7));
  const nextMonth = month === 12 ? 1 : month + 1;
  const horizon = addDays(day, 45);
  const recent = addDays(day, -7);
  return (items || []).filter((item) => {
    if (!owns(item)) return false;
    const listBy = asDateISO(item.listBy);
    if (listBy && horizon && listBy <= horizon && listBy >= recent) return true;
    const peaks = monthList(item.peak);
    return peaks.includes(month) || peaks.includes(nextMonth);
  });
}

function monthList(value) {
  return String(value || '')
    .split(/[^A-Za-z]+/)
    .map((part) => MONTHS[part.toLowerCase()])
    .filter(Boolean);
}

function addDays(iso, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function profitThisMonth(items, today) {
  const month = String(today || '').slice(0, 7);
  let total = 0;
  for (const item of items || []) {
    if (normalizeHeader(item.status) !== 'sold') continue;
    if (asDateISO(item.soldDate).slice(0, 7) !== month) continue;
    const shown = displayMoney(item);
    if (shown.profit != null) total += shown.profit;
  }
  return total;
}

export function parseSettings(rows) {
  const found = {};
  for (const row of rows || []) {
    const label = normalizeHeader(row && row[0]);
    if (!label || label === 'setting') continue;
    found[label] = row[1];
  }
  const target = found['target roi'];
  const goal = found['monthly goal'] != null ? found['monthly goal']
    : found['monthly profit goal'] != null ? found['monthly profit goal']
      : found['profit goal'];
  const fees = found['expected selling fees'] != null ? found['expected selling fees']
    : found['default selling fees'] != null ? found['default selling fees']
      : found['selling fee estimate'];
  return {
    targetRoi: target == null || target === '' ? null : parseRoi(target),
    monthlyGoal: goal == null || goal === '' ? null : money(goal),
    expectedFees: fees == null || fees === '' ? null : money(fees)
  };
}

export function monthlyGoal(settings, localValue) {
  if (settings && settings.monthlyGoal != null) return settings.monthlyGoal;
  const local = money(localValue);
  return local == null ? DEFAULT_MONTHLY_GOAL : local;
}

export function zonedParts(date, timeZone = TIME_ZONE) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: 'numeric',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hourCycle: 'h23'
  });
  const parts = {};
  for (const part of fmt.formatToParts(date)) parts[part.type] = part.value;
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  return {
    hour,
    minute: Number(parts.minute),
    day: parts.year + '-' + parts.month + '-' + parts.day
  };
}

export function cronPlan(date, timeZone = TIME_ZONE) {
  const parts = zonedParts(date, timeZone);
  const quiet = parts.hour >= 21 || parts.hour < 8;
  // Hour 9 covers the one daily Vercel run during daylight saving time
  // (13:15 UTC is 8:15 AM standard time and 9:15 AM daylight time).
  const morning = parts.hour === 8 || parts.hour === 9;
  return {
    quiet,
    day: parts.day,
    hour: parts.hour,
    sendDeals: !quiet && (DEAL_SCAN_HOURS.includes(parts.hour) || morning),
    sendListBy: !quiet && morning
  };
}

export function todayISO(date = new Date(), timeZone = TIME_ZONE) {
  return zonedParts(date, timeZone).day;
}

function dollars(value) {
  const number = money(value);
  if (number == null) return '';
  const rounded = Math.round(number);
  return '$' + rounded.toLocaleString('en-US');
}

export function selectDealAlerts({ deals, target, expectedFees, notifiedKeys, seeded } = {}) {
  const seen = new Set(notifiedKeys || []);
  const strong = [];
  for (const deal of deals || []) {
    if (normalizeHeader(deal.status) === 'bought') continue;
    const margin = dealMargin({
      asking: deal.asking,
      usedValue: deal.usedValue,
      fees: expectedFees,
      repairs: deal.repairs,
      estProfit: deal.estProfit,
      target: target == null ? DEFAULT_TARGET_ROI : target
    });
    if (!margin.meets) continue;
    const key = 'deal:' + deal.row;
    strong.push({ deal, key });
  }
  if (!seeded) {
    return { send: [], seed: strong.map((row) => row.key) };
  }
  const send = [];
  for (const row of strong) {
    if (seen.has(row.key)) continue;
    const offer = money(row.deal.suggestedOffer);
    const profit = looseMoney(row.deal.estProfit);
    const offerText = offer == null ? '' : ', offer ' + dollars(offer);
    const profitText = profit == null ? '' : ', ~' + dollars(profit) + ' profit';
    send.push({
      key: row.key,
      title: 'Strong deal',
      body: 'Strong deal: ' + row.deal.item + offerText + profitText,
      path: DEALS_PATH
    });
  }
  return { send, seed: [] };
}

const LIST_BY_SKIP = new Set(['listed', 'sold', 'watching', 'offer pending', '']);

export function selectListByAlerts({ items, today, notifiedKeys } = {}) {
  const seen = new Set(notifiedKeys || []);
  const alerts = [];
  for (const item of items || []) {
    const status = normalizeHeader(item.status);
    if (LIST_BY_SKIP.has(status)) continue;
    const listBy = asDateISO(item.listBy);
    if (!item.sku || !listBy || listBy > today) continue;
    const key = 'listby:' + item.sku + ':' + today;
    if (seen.has(key)) continue;
    alerts.push({
      key,
      title: 'Time to list',
      body: (item.item || item.sku) + ' should be listed',
      path: ITEM_PATH + '?sku=' + encodeURIComponent(item.sku)
    });
  }
  return alerts;
}

export function alertsForSubscription(plan, { dealsEnabled, listByEnabled, dealAlerts, listAlerts } = {}) {
  if (!plan || plan.quiet) return [];
  const out = [];
  if (plan.sendDeals && dealsEnabled) out.push(...(dealAlerts || []));
  if (plan.sendListBy && listByEnabled) out.push(...(listAlerts || []));
  return out;
}

export function metricMap(rows) {
  const out = {};
  for (const row of rows || []) {
    const label = normalizeHeader(row && row[0]);
    if (!label) continue;
    out[label] = row[1];
  }
  return out;
}

export function userMayUseFlip({ email, firstName, allowedEmails } = {}) {
  const allow = String(allowedEmails || '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  const mail = String(email || '').trim().toLowerCase();
  if (allow.length) return allow.includes(mail);
  return String(firstName || '').trim().toLowerCase() === 'steve';
}

export function presentDeal(deal, settings = {}, seasons = []) {
  const target = settings.targetRoi == null ? DEFAULT_TARGET_ROI : settings.targetRoi;
  const margin = dealMargin({
    asking: deal.asking,
    usedValue: deal.usedValue,
    fees: settings.expectedFees,
    repairs: deal.repairs,
    estProfit: deal.estProfit,
    target
  });
  const season = matchSeason(deal.item, deal.category, seasons);
  const askingN = money(deal.asking);
  let askingVsMax = 'unknown';
  if (margin.maxBuy != null && askingN != null) {
    askingVsMax = askingN <= margin.maxBuy ? 'under' : 'over';
  }
  return Object.assign({}, deal, {
    seasonLabel: season ? season.label : '',
    seasonCategory: season ? season.category : '',
    maxBuy: margin.maxBuy,
    meetsTarget: margin.meets,
    feesAssumedZero: margin.feesAssumedZero,
    askingVsMax
  });
}

export function summarize({ items, metrics, settings, localGoal, today } = {}) {
  const target = !settings || settings.targetRoi == null ? DEFAULT_TARGET_ROI : settings.targetRoi;
  const goal = monthlyGoal(settings || {}, localGoal);
  const list = items || [];
  let realized = metricValue(metrics, 'total net profit');
  if (realized == null) {
    realized = 0;
    for (const item of list) {
      if (normalizeHeader(item.status) !== 'sold') continue;
      const shown = displayMoney(item);
      if (shown.profit != null) realized += shown.profit;
    }
  }
  let tied = metricValue(metrics, 'total invested in unsold inventory');
  if (tied == null) {
    tied = 0;
    for (const item of list) {
      if (normalizeHeader(item.status) === 'sold' || money(item.soldPrice) != null) continue;
      const cost = money(item.totalCost);
      const fallback = (money(item.paid) || 0) + (money(item.repairs) || 0) + (money(item.fees) || 0) + (money(item.other) || 0);
      const amount = cost != null ? cost : fallback;
      if (amount) tied += amount;
    }
  }
  let average = metricRoi(metrics, 'average roi');
  if (average == null) {
    const rois = [];
    for (const item of list) {
      if (normalizeHeader(item.status) !== 'sold') continue;
      const shown = displayMoney(item);
      if (shown.roi != null) rois.push(shown.roi);
    }
    average = rois.length ? rois.reduce((sum, value) => sum + value, 0) / rois.length : null;
  }
  return {
    realizedProfit: realized,
    tiedUp: tied,
    averageRoi: average,
    targetRoi: target,
    monthProfit: profitThisMonth(list, today),
    goal,
    goalFromSheet: !!(settings && settings.monthlyGoal != null),
    listSoon: listSoon(list, today)
  };
}

function metricValue(metrics, label) {
  if (!metrics) return null;
  const value = metrics[normalizeHeader(label)];
  if (value == null || value === '') return null;
  return money(value);
}

function metricRoi(metrics, label) {
  if (!metrics) return null;
  const value = metrics[normalizeHeader(label)];
  if (value == null || value === '') return null;
  return parseRoi(value);
}

export function formatMoney(value) {
  const number = money(value);
  if (number == null) return '';
  const whole = Math.round(number) === number;
  return number.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: whole ? 0 : 2
  });
}

export function formatPercent(value) {
  const number = typeof value === 'number' ? value : money(value);
  if (number == null) return '';
  return Math.round(number * 100) + '%';
}
