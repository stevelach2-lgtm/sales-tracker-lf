# Flip Tracker setup

Flip lives at `/flip` on the same site as the sales tracker. Steve signs in with the same email and password. The list of buys stays in the Google Sheet. This phone app only reads and fills in the blank cells.

Do these steps once. You do not need to do them again when the app updates.

## 1. Share the sheet with a Google robot

1. Open [Google Cloud](https://console.cloud.google.com/) and create a project. Any name is fine.
2. Turn on the **Google Sheets API** for that project.
3. Create a service account. Download its JSON key.
4. Open the sheet **Flip Inventory - Steve**.
5. Click Share and add the robot's email (it ends in `gserviceaccount.com`) as an **Editor**.

## 2. Add the keys in Vercel

Open the Vercel project **sales-tracker-lf**, then Settings, then Environment Variables. Add these for Production and Preview. Do not put the keys in the git repo.

| Name | What to paste |
| --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | The whole JSON key file, as one line. |
| `CRON_SECRET` | A long random password you make up. Vercel sends it when it runs the alert check. |
| `VAPID_PUBLIC_KEY` | From the command in the next step. |
| `VAPID_PRIVATE_KEY` | From that same command. Keep this private. |
| `VAPID_SUBJECT` | `mailto:` plus Steve's email. Example: `mailto:steve@example.com`. |

These are already set for the sales tracker. Leave them as they are.

| Name | Why it is there |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Saves photos and iPhone alert signups. Never put this in the phone app. |

You can skip these. The app already knows the real values.

| Name | Only if you need to point somewhere else |
| --- | --- |
| `FLIP_SHEET_ID` | Defaults to `1nISePogowMnjJoYC1bKcEgx6XD4JiBHzRn2QQNfaops`. |
| `FLIP_ALLOWED_EMAILS` | Comma-separated emails if someone besides Steve should open Flip. If you leave it blank, only the login whose profile name is Steve can open it. |
| `SUPABASE_URL` | Defaults to the sales tracker project. |
| `SUPABASE_ANON_KEY` | Defaults to the same public key already in the sales tracker. |

To make the two notification keys, run this on a computer and copy the two lines it prints. Do not commit them.

```
npx web-push generate-vapid-keys
```

## 3. Alert table

The alert signups live in the sales tracker Supabase project (`gktnrjtmuxhnxggqgpny`). The SQL file `migrations/2026-11-30_flip_push.sql` creates two tables and a private photo bucket named `flip-photos`. Run that file in the Supabase SQL editor if the tables are not there yet.

Photos are private. The phone app asks the server for a short-lived link. Visitors cannot browse them.

## 4. Point the sheet QR codes at the item page

The item address does not change:

`https://sales-tracker-lf.vercel.app/flip/item?sku=FLP-0001`

Replace `FLP-0001` with the SKU on that row. The plain iPhone camera should open that page.

On the Labels tab, column F, and on Inventory column AL (`QR (open row)`), point the QR at that address. A formula that does it, on Inventory row 2, looks like this. Do not let the app write this cell. It is a formula, and the app leaves formula cells alone.

```
=IF(A2="","",IMAGE("https://quickchart.io/qr?size=150&text="&ENCODEURL("https://sales-tracker-lf.vercel.app/flip/item?sku="&A2)))
```

Copy it down the rows that should have a label.

## 5. Put it on the iPhone

1. Open `https://sales-tracker-lf.vercel.app/flip/` in Safari.
2. Sign in.
3. Tap Share, then **Add to Home Screen**. Name it Flip.
4. Open Flip from the new icon.
5. Tap **Allow notifications**. iPhone only shows the permission after that tap, and only from the home-screen icon.

## 6. Alerts run once each morning

The check is scheduled once a day at 13:15 UTC. That is 8:15 AM Eastern in winter and 9:15 AM Eastern in summer. The free Vercel plan rejects a schedule that runs more than once a day, and that rejection blocks the whole site from deploying.

- The morning run sends strong-deal alerts and the "time to list" reminders.
- Nothing sends from 9 PM to 8 AM.
- The code also knows the later deal checks at 11:15, 2:15, 5:15, and 8:15 Eastern. They stay quiet on this once-a-day schedule.
- On a Vercel plan that allows more than one run a day, change the schedule in `vercel.json` from `15 13 * * *` to `15 * * * *`. The app then sends only in those Eastern hours and still stays quiet overnight.

The first check remembers deals already on the sheet and stays quiet about them. Deals added after that can send an alert.

## What the app writes

- New buys are added on the next empty Inventory row. The app does not sort the sheet.
- It fills name, category, paid, storage, status, date bought, and a photo link.
- If that row already has an SKU formula, the sheet keeps the formula. Past row 201, the app writes the next `FLP-0000` code itself.
- Selling fees go in **Selling fees**. Repair costs add onto **Repair/parts cost**. Notes get a line for each repair.
- The first photo adds a **Photo** column after the last column. It does not insert a column in the middle.
- A bought deal only changes that deal's Status cell to `Bought`.
- Profit Summary is never written.
