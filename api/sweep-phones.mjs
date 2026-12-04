// Daily backup for the follow-up phone wipe. Vercel Cron calls this once a day
// (Hobby plans only allow a daily cron). The database trigger on
// followup_touches is what actually clears the phone when a text is logged.
// The database trigger on followup_touches is what actually clears the phone
// when a text is logged. This route only calls sweep_followup_phones, which
// updates rows with phone_hold = true that already have a sent follow-up.
// It does not rewrite historical leads.
//
// Needs CRON_SECRET (Vercel sends it as Authorization: Bearer) and
// SUPABASE_SERVICE_ROLE_KEY. If the service role is not set, the route
// reports that and does not touch the database.

import { json } from './_auth.mjs';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://gktnrjtmuxhnxggqgpny.supabase.co';

export async function GET(request) {
  const secret = process.env.CRON_SECRET || '';
  const header = (request.headers.get('authorization') || '').trim();
  if (!secret || header !== 'Bearer ' + secret) {
    return json(401, { error: 'Unauthorized' });
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) {
    return json(200, { swept: false, reason: 'SUPABASE_SERVICE_ROLE_KEY is not set' });
  }
  let response;
  try {
    response = await fetch(SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/sweep_followup_phones', {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json'
      },
      body: '{}'
    });
  } catch (error) {
    return json(502, { error: 'Sweep failed' });
  }
  if (!response.ok) return json(502, { error: 'Sweep failed' });
  const cleared = await response.json();
  return json(200, { swept: true, cleared: cleared });
}
