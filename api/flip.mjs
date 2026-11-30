// Flip Tracker API. Login is the same Supabase account as the sales tracker.
// Inventory writes touch input cells only. Profit Summary is never written.

import { json, requireUser } from './_auth.mjs';
import { createSheets } from './flip-sheets.mjs';
import { createStore } from './flip-store.mjs';
import {
  DEFAULT_SHEET_ID,
  addRepairCost,
  appendRepairNote,
  asDateISO,
  cellsToWrite,
  columnLetter,
  dealsUrl,
  displayMoney,
  instantProfit,
  isFormula,
  itemUrl,
  mapHeaders,
  metricMap,
  money,
  nextAppendRow,
  normalizeHeader,
  parseSettings,
  presentDeal,
  rankDeals,
  summarize,
  todayISO,
  userMayUseFlip
} from '../flip/logic.mjs';

const TABS = {
  inventory: 'Inventory',
  deals: 'Deals Log',
  settings: 'Settings',
  seasons: 'Seasons',
  summary: 'Profit Summary'
};

function sheetId(env) {
  return (env.FLIP_SHEET_ID || DEFAULT_SHEET_ID).trim();
}

function a1(tab, letter, row) {
  const name = /[^A-Za-z0-9_]/.test(tab) ? "'" + tab.replace(/'/g, "''") + "'" : tab;
  return name + '!' + letter + row;
}

function cell(row, fields, field) {
  const index = fields[field];
  if (index == null || !row) return '';
  return row[index] == null ? '' : row[index];
}

function text(value) {
  return String(value || '').trim();
}

function mergeTemplate(top, bottom) {
  const width = Math.max((top || []).length, (bottom || []).length);
  const out = [];
  for (let i = 0; i < width; i += 1) {
    if (isFormula(top && top[i])) out[i] = top[i];
    else if (isFormula(bottom && bottom[i])) out[i] = bottom[i];
    else out[i] = (top && top[i]) || (bottom && bottom[i]) || '';
  }
  return out;
}

export async function readBook(sheets, env) {
  const id = sheetId(env);
  const [values, formulas] = await Promise.all([
    sheets.batchGet(id, [
      'Inventory!A1:AZ500',
      "'Deals Log'!A1:Z800",
      'Settings!A1:B40',
      'Seasons!A1:I80',
      "'Profit Summary'!A1:B30"
    ], 'UNFORMATTED_VALUE'),
    sheets.batchGet(id, [
      'Inventory!A1:A250',
      'Inventory!A2:AZ2',
      'Inventory!A201:AZ201'
    ], 'FORMULA')
  ]);
  const inventory = values[0] || [];
  const deals = values[1] || [];
  return {
    id,
    headers: inventory[0] || [],
    inventoryRows: inventory.slice(1),
    skuFormulas: (formulas[0] || []).slice(1),
    template: mergeTemplate((formulas[1] || [])[0], (formulas[2] || [])[0]),
    deals,
    settings: parseSettings(values[2] || []),
    seasons: seasonRows(values[3] || []),
    metrics: metricMap(values[4] || [])
  };
}

function seasonRows(rows) {
  const header = (rows[0] || []).map(normalizeHeader);
  const col = (name) => header.findIndex((label) => label === name || label.startsWith(name + ' '));
  const category = col('category');
  const season = col('season');
  const peak = col('peak sell months');
  const buy = col('buy cheap');
  return rows.slice(1).map((row) => ({
    category: row[category] || '',
    season: row[season] || '',
    peakMonths: row[peak] || '',
    buyMonths: row[buy] || ''
  })).filter((row) => text(row.category));
}

function dealRows(rows) {
  const header = (rows[0] || []).map(normalizeHeader);
  const col = (aliases) => header.findIndex((label) => aliases.some((alias) => label === alias || label.startsWith(alias + ' ')));
  const fields = {
    dateFound: col(['date found']),
    item: col(['item']),
    listingUrl: col(['listing url']),
    location: col(['location']),
    asking: col(['asking']),
    usedValue: col(['used value']),
    newRetail: col(['new retail']),
    suggestedOffer: col(['suggested offer']),
    estProfit: col(['est profit']),
    verdict: col(['verdict']),
    status: col(['status'])
  };
  const deals = [];
  rows.slice(1).forEach((row, index) => {
    const item = fields.item < 0 ? '' : row[fields.item];
    if (!text(item)) return;
    const pick = (field) => (fields[field] < 0 ? '' : row[fields[field]]);
    deals.push({
      row: index + 2,
      dateFound: asDateISO(pick('dateFound')) || text(pick('dateFound')),
      item: text(item),
      listingUrl: text(pick('listingUrl')),
      location: text(pick('location')),
      asking: pick('asking'),
      usedValue: pick('usedValue'),
      newRetail: pick('newRetail'),
      suggestedOffer: pick('suggestedOffer'),
      estProfit: pick('estProfit'),
      verdict: text(pick('verdict')),
      status: text(pick('status'))
    });
  });
  return { deals, statusIndex: fields.status };
}

export function itemsFrom(headers, rows) {
  const mapped = mapHeaders(headers);
  const items = [];
  rows.forEach((row, index) => {
    const sku = text(cell(row, mapped.fields, 'sku'));
    const name = text(cell(row, mapped.fields, 'item'));
    if (!sku && !name) return;
    const num = (field) => {
      const value = money(cell(row, mapped.fields, field));
      return value;
    };
    items.push({
      row: index + 2,
      sku,
      item: name,
      brand: text(cell(row, mapped.fields, 'brand')),
      category: text(cell(row, mapped.fields, 'category')),
      status: text(cell(row, mapped.fields, 'status')),
      listingUrl: text(cell(row, mapped.fields, 'listingUrl')),
      sellerLocation: text(cell(row, mapped.fields, 'sellerLocation')),
      asking: num('asking'),
      paid: num('paid'),
      usedValue: num('usedValue'),
      repairs: num('repair'),
      storage: text(cell(row, mapped.fields, 'storage')),
      peak: text(cell(row, mapped.fields, 'peak')),
      listBy: asDateISO(cell(row, mapped.fields, 'listBy')),
      boughtDate: asDateISO(cell(row, mapped.fields, 'boughtDate')),
      listedDate: asDateISO(cell(row, mapped.fields, 'listedDate')),
      soldPrice: num('soldPrice'),
      soldDate: asDateISO(cell(row, mapped.fields, 'soldDate')),
      notes: text(cell(row, mapped.fields, 'notes')),
      fees: num('fees'),
      other: num('other'),
      photo: text(cell(row, mapped.fields, 'photo')),
      estProfit: num('estProfit'),
      roi: num('roi'),
      actualProfit: num('actualProfit'),
      netProfit: num('netProfit'),
      profitPct: num('profitPct'),
      estIfUnsold: num('estIfUnsold'),
      daysHeld: num('daysHeld'),
      totalCost: num('totalCost')
    });
  });
  return items;
}

function findItem(items, sku) {
  const want = text(sku).toLowerCase();
  return items.find((item) => item.sku.toLowerCase() === want) || null;
}

function unique(list) {
  return [...new Set(list.map((value) => text(value)).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function sheetError(error, sheets) {
  if (error && error.code === 'not-configured') {
    return json(503, { error: 'The sheet is not connected yet.', shareWith: sheets.email() });
  }
  if (error && error.code === 'not-shared') {
    return json(503, { error: 'Share the Flip Inventory sheet with the Google robot.', shareWith: sheets.email() });
  }
  return json(502, { error: 'The sheet did not answer. Try again.' });
}

function writePayload(tab, rowNumber, plan) {
  const data = [];
  if (plan.photoHeader) {
    const photo = plan.cells.find((entry) => entry.field === 'photo');
    if (photo) data.push({ range: a1(tab, photo.letter, 1), values: [[plan.photoHeader]] });
  }
  for (const entry of plan.cells) {
    data.push({ range: a1(tab, entry.letter, rowNumber), values: [[entry.value]] });
  }
  return data;
}

function planFor(book, rowNumber, values) {
  const formulaRow = book.skuFormulas[rowNumber - 2] || [];
  return cellsToWrite({
    headers: book.headers,
    templateRow: book.template,
    targetSkuFormula: formulaRow[0] || '',
    rowNumber,
    existingSkus: itemsFrom(book.headers, book.inventoryRows).map((item) => item.sku),
    values
  });
}

async function load(sheets, env) {
  const book = await readBook(sheets, env);
  const items = itemsFrom(book.headers, book.inventoryRows);
  return { book, items };
}

async function rereadItem(sheets, env, book, rowNumber) {
  const rows = await sheets.batchGet(book.id, ['Inventory!A' + rowNumber + ':AZ' + rowNumber], 'UNFORMATTED_VALUE');
  const items = itemsFrom(book.headers, rows[0] || []);
  return items[0] || null;
}

function filled(body) {
  const values = { status: 'Bought', boughtDate: todayISO() };
  const name = text(body.item);
  if (name) values.item = name;
  if (text(body.category)) values.category = text(body.category);
  if (text(body.brand)) values.brand = text(body.brand);
  if (text(body.storage)) values.storage = text(body.storage);
  if (text(body.listingUrl)) values.listingUrl = text(body.listingUrl);
  if (text(body.location || body.sellerLocation)) values.sellerLocation = text(body.location || body.sellerLocation);
  if (text(body.notes)) values.notes = text(body.notes);
  const paid = money(body.paid);
  if (paid != null) values.paid = paid;
  const used = money(body.usedValue);
  if (used != null) values.usedValue = used;
  const asking = money(body.asking);
  if (asking != null) values.asking = asking;
  const retail = money(body.newRetail);
  if (retail != null) values.newRetail = retail;
  return values;
}

async function attachPhoto(store, values, plan, body) {
  if (!body.photoBase64) return { values, warning: '' };
  if (!store.configured()) return { values, warning: 'The photo was not saved. Photo storage is not set up yet.' };
  const type = body.photoType === 'image/png' ? 'image/png' : 'image/jpeg';
  let bytes;
  try { bytes = Buffer.from(String(body.photoBase64), 'base64'); }
  catch (error) { return { values, warning: 'The photo was not saved.' }; }
  if (!bytes.length || bytes.length > 4500000) return { values, warning: 'That photo is too big. Try again.' };
  try {
    const stored = await store.uploadPhoto(bytes, type, plan.sku.sku || 'new');
    return { values: Object.assign({}, values, { photo: stored }), warning: '' };
  } catch (error) {
    return { values, warning: 'The photo was not saved. The buy can still be recorded.' };
  }
}

export async function handleFlip(request, deps) {
  const env = (deps && deps.env) || process.env;
  const requireFn = (deps && deps.requireUser) || requireUser;
  const auth = await requireFn(request);
  if (!auth.user) return auth.response || json(401, { error: 'Sign in required' });
  const sheets = (deps && deps.sheets) || createSheets({ env, fetch: deps && deps.fetch });
  const store = (deps && deps.store) || createStore({ env, fetch: deps && deps.fetch });
  let firstName = '';
  if (!text(env.FLIP_ALLOWED_EMAILS)) {
    try { firstName = await store.firstName(auth.user, auth.token); }
    catch (error) { firstName = ''; }
  }
  if (!userMayUseFlip({ email: auth.user.email, firstName, allowedEmails: env.FLIP_ALLOWED_EMAILS || '' })) {
    return json(403, { error: "Use Steve's sales tracker sign-in." });
  }

  const url = new URL(request.url);
  try {
    if (request.method === 'GET') return await handleGet(url, sheets, store, env, auth.user);
    if (request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch (error) { return json(400, { error: 'Something was missing.' }); }
      return await handlePost(body, sheets, store, env, auth.user);
    }
    return json(405, { error: 'That action is not available.' });
  } catch (error) {
    return sheetError(error, sheets);
  }
}

async function handleGet(url, sheets, store, env, user) {
  const view = url.searchParams.get('view') || 'home';
  if (view === 'meta') {
    let notify = null;
    try { notify = await store.togglesFor(user.id); } catch (error) { notify = null; }
    return json(200, {
      vapidPublicKey: env.VAPID_PUBLIC_KEY || '',
      notify: notify || { dealsEnabled: true, listByEnabled: true },
      sheetReady: sheets.configured(),
      photosReady: store.configured(),
      itemUrlExample: itemUrl('FLP-0001'),
      dealsUrl: dealsUrl()
    });
  }
  const { book, items } = await load(sheets, env);
  const today = todayISO();
  if (view === 'item') {
    const item = findItem(items, url.searchParams.get('sku'));
    if (!item) return json(404, { error: 'No item with that code.' });
    item.photoUrl = await safeSign(store, item.photo);
    item.shown = displayMoney(item);
    item.url = item.sku ? itemUrl(item.sku) : '';
    return json(200, { item, settings: book.settings, today });
  }
  if (view === 'deals') {
    const parsed = dealRows(book.deals);
    const deals = rankDeals(parsed.deals).map((deal) => presentDeal(deal, book.settings, book.seasons));
    return json(200, { deals, settings: book.settings, today, refreshedAt: new Date().toISOString() });
  }
  const summary = summarize({
    items,
    metrics: book.metrics,
    settings: book.settings,
    localGoal: null,
    today
  });
  const categories = unique(items.map((item) => item.category).concat(book.seasons.map((row) => row.category)));
  const locations = unique(items.map((item) => item.storage));
  return json(200, { today, settings: book.settings, summary, items, categories, locations });
}

async function safeSign(store, path) {
  try { return await store.signPhoto(path); }
  catch (error) { return ''; }
}

async function handlePost(body, sheets, store, env, user) {
  const action = text(body.action);
  if (action === 'subscribe') return saveSub(store, user, body);
  if (action === 'notify-settings') return saveToggles(store, user, body);
  if (action === 'buy' || action === 'buy-deal') return saveBuy(sheets, store, env, body);
  if (action === 'repair') return saveRepair(sheets, env, body);
  if (action === 'listed') return saveListed(sheets, env, body);
  if (action === 'sold') return saveSold(sheets, env, body);
  return json(400, { error: 'That action is not available.' });
}

async function saveSub(store, user, body) {
  const sub = body.subscription || {};
  if (!sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
    return json(400, { error: 'The phone did not share a notification signup.' });
  }
  if (!store.configured()) return json(503, { error: 'Notifications are not set up yet.' });
  await store.saveSubscription({
    user_id: user.id,
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    deals_enabled: body.dealsEnabled !== false,
    list_by_enabled: body.listByEnabled !== false,
    updated_at: new Date().toISOString()
  });
  return json(200, { ok: true });
}

async function saveToggles(store, user, body) {
  if (!store.configured()) return json(503, { error: 'Notifications are not set up yet.' });
  await store.updateToggles(user.id, {
    deals_enabled: body.dealsEnabled !== false,
    list_by_enabled: body.listByEnabled !== false
  });
  return json(200, { ok: true });
}

async function saveBuy(sheets, store, env, body) {
  if (!text(body.item)) return json(400, { error: 'Type what you bought.' });
  if (money(body.paid) == null) return json(400, { error: 'Type what you paid.' });
  const { book } = await load(sheets, env);
  const items = itemsFrom(book.headers, book.inventoryRows);
  const rowNumber = nextAppendRow(items);
  let values = filled(body);
  let plan = planFor(book, rowNumber, values);
  const photo = await attachPhoto(store, values, plan, body);
  values = photo.values;
  plan = planFor(book, rowNumber, values);
  const data = writePayload(TABS.inventory, rowNumber, plan);
  if (!data.length) return json(500, { error: 'Nothing could be written.' });
  await sheets.batchUpdate(book.id, data);
  if (body.dealRow) await markDealBought(sheets, book, Number(body.dealRow));
  const saved = await rereadItem(sheets, env, book, rowNumber);
  const sku = (saved && saved.sku) || plan.sku.sku || '';
  if (saved) {
    saved.photoUrl = await safeSign(store, saved.photo);
    saved.shown = displayMoney(saved);
    saved.url = sku ? itemUrl(sku) : '';
  }
  return json(200, {
    ok: true,
    sku,
    url: sku ? itemUrl(sku) : '',
    item: saved,
    warning: photo.warning,
    row: rowNumber
  });
}

async function markDealBought(sheets, book, rowNumber) {
  if (!Number.isInteger(rowNumber) || rowNumber < 2) return;
  const parsed = dealRows(book.deals);
  if (parsed.statusIndex < 0) return;
  const deal = parsed.deals.find((row) => row.row === rowNumber);
  if (!deal) return;
  await sheets.batchUpdate(book.id, [{
    range: a1(TABS.deals, columnLetter(parsed.statusIndex), rowNumber),
    values: [['Bought']]
  }]);
}

async function saveRepair(sheets, env, body) {
  if (money(body.cost) == null) return json(400, { error: 'Type the repair cost.' });
  const { book, items } = await load(sheets, env);
  const item = findItem(items, body.sku);
  if (!item) return json(404, { error: 'No item with that code.' });
  const values = {
    repair: addRepairCost(item.repairs, body.cost),
    notes: appendRepairNote(item.notes, { cost: body.cost, note: body.note, date: todayISO() })
  };
  const plan = planFor(book, item.row, values);
  await sheets.batchUpdate(book.id, writePayload(TABS.inventory, item.row, plan));
  const saved = await rereadItem(sheets, env, book, item.row);
  if (saved) saved.shown = displayMoney(saved);
  return json(200, { ok: true, item: saved });
}

async function saveListed(sheets, env, body) {
  const { book, items } = await load(sheets, env);
  const item = findItem(items, body.sku);
  if (!item) return json(404, { error: 'No item with that code.' });
  const plan = planFor(book, item.row, { status: 'Listed', listedDate: todayISO() });
  await sheets.batchUpdate(book.id, writePayload(TABS.inventory, item.row, plan));
  const saved = await rereadItem(sheets, env, book, item.row);
  if (saved) saved.shown = displayMoney(saved);
  return json(200, { ok: true, item: saved });
}

async function saveSold(sheets, env, body) {
  if (money(body.soldPrice) == null) return json(400, { error: 'Type the sold price.' });
  const { book, items } = await load(sheets, env);
  const item = findItem(items, body.sku);
  if (!item) return json(404, { error: 'No item with that code.' });
  const fees = money(body.fees);
  const instant = instantProfit({
    soldPrice: body.soldPrice,
    fees: fees == null ? 0 : fees,
    paid: item.paid,
    repairs: item.repairs
  });
  const plan = planFor(book, item.row, {
    status: 'Sold',
    soldDate: todayISO(),
    soldPrice: money(body.soldPrice),
    fees: fees == null ? 0 : fees
  });
  await sheets.batchUpdate(book.id, writePayload(TABS.inventory, item.row, plan));
  const saved = await rereadItem(sheets, env, book, item.row);
  if (saved) saved.shown = displayMoney(saved);
  return json(200, { ok: true, instant, item: saved });
}

export async function GET(request) {
  return handleFlip(request);
}

export async function POST(request) {
  return handleFlip(request);
}

export default {
  async fetch(request) {
    return handleFlip(request);
  }
};

export { a1, dealRows, seasonRows };
