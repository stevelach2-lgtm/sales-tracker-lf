// Hourly check. Quiet hours and the 3-hour deal windows are decided in Eastern time.
// Vercel calls this with Authorization: Bearer $CRON_SECRET.

import { timingSafeEqual } from 'crypto';
import { json } from './_auth.mjs';
import { createSheets } from './flip-sheets.mjs';
import { createStore } from './flip-store.mjs';
import { readBook, itemsFrom, dealRows } from './flip.mjs';
import {
  alertsForSubscription,
  cronPlan,
  dealsUrl,
  itemUrl,
  selectDealAlerts,
  selectListByAlerts
} from '../flip/logic.mjs';

function secretOk(request, env) {
  const expected = env.CRON_SECRET || '';
  if (!expected) return false;
  const header = request.headers.get('authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  const left = Buffer.from(token);
  const right = Buffer.from(expected);
  if (!left.length || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function absolute(path) {
  if (!path) return dealsUrl();
  if (path.startsWith('/flip/deals')) return dealsUrl();
  if (path.startsWith('/flip/item')) {
    const sku = new URL('https://flip.local' + path).searchParams.get('sku');
    return itemUrl(sku || '');
  }
  return dealsUrl();
}

async function pushOne(sub, alert, env) {
  const webpush = await import('web-push');
  const sender = webpush.default || webpush;
  const subject = env.VAPID_SUBJECT || 'mailto:flip@sales-tracker-lf.vercel.app';
  sender.setVapidDetails(subject, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  await sender.sendNotification({
    endpoint: sub.endpoint,
    keys: { p256dh: sub.p256dh, auth: sub.auth }
  }, JSON.stringify({
    title: alert.title,
    body: alert.body,
    url: absolute(alert.path)
  }));
}

export async function handleCron(request, deps) {
  const env = (deps && deps.env) || process.env;
  if (!secretOk(request, env)) return json(401, { error: 'Not allowed' });
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return json(503, { error: 'Notification keys are not set up yet.' });
  }
  const plan = cronPlan(deps && deps.now ? deps.now() : new Date());
  if (plan.quiet) return json(200, { ok: true, skipped: 'quiet' });
  if (!plan.sendDeals && !plan.sendListBy) return json(200, { ok: true, skipped: 'not-a-scan-hour' });

  const sheets = (deps && deps.sheets) || createSheets({ env, fetch: deps && deps.fetch });
  const store = (deps && deps.store) || createStore({ env, fetch: deps && deps.fetch });
  const send = (deps && deps.send) || ((sub, alert) => pushOne(sub, alert, env));
  let book;
  try {
    book = deps && deps.book ? deps.book : await readBook(sheets, env);
  } catch (error) {
    return json(502, { error: 'The sheet did not answer. Try again.' });
  }
  const items = itemsFrom(book.headers, book.inventoryRows);
  const parsed = dealRows(book.deals || []);
  const remembered = await store.sentKeys(plan.day);
  const dealPick = selectDealAlerts({
    deals: parsed.deals,
    target: book.settings.targetRoi,
    expectedFees: book.settings.expectedFees,
    notifiedKeys: remembered.keys,
    seeded: remembered.seeded
  });
  if (!remembered.seeded) {
    await store.markSent([{ kind: 'meta', dedupe_key: 'deals-seeded' }].concat(
      dealPick.seed.map((key) => ({ kind: 'deal', dedupe_key: key }))
    ));
  }
  const dealAlerts = remembered.seeded && plan.sendDeals ? dealPick.send : [];
  const listAlerts = plan.sendListBy
    ? selectListByAlerts({ items, today: plan.day, notifiedKeys: remembered.keys })
    : [];
  const subscriptions = await store.listSubscriptions();
  const delivered = new Set();
  let sent = 0;
  for (const sub of subscriptions) {
    const alerts = alertsForSubscription(plan, {
      dealsEnabled: sub.deals_enabled !== false,
      listByEnabled: sub.list_by_enabled !== false,
      dealAlerts,
      listAlerts
    });
    for (const alert of alerts) {
      try {
        await send(sub, alert);
        delivered.add(alert.key);
        sent += 1;
      } catch (error) {
        const status = error && (error.statusCode || error.status);
        if (status === 404 || status === 410) {
          try { await store.deleteSubscription(sub.endpoint); } catch (ignore) { /* already gone */ }
        }
      }
    }
  }
  if (delivered.size) {
    await store.markSent([...delivered].map((key) => ({
      kind: key.startsWith('listby:') ? 'listby' : 'deal',
      dedupe_key: key
    })));
  }
  return json(200, {
    ok: true,
    day: plan.day,
    seeded: !remembered.seeded,
    dealAlerts: dealAlerts.length,
    listAlerts: listAlerts.length,
    sent
  });
}

export async function GET(request) {
  return handleCron(request);
}

export default {
  async fetch(request) {
    return handleCron(request);
  }
};
