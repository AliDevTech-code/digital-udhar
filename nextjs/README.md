# Digital Udhar – Next.js edition

The app lives in the `nextjs/` directory of the Digital Udhar repository. Next.js App Router, React, Tailwind CSS, PostgreSQL and server-side accounts; optional encrypted trusted-device storage for offline use.

## Vercel setup (one time)
1. Import the existing GitHub repository into a **new** Vercel project. Select Next.js and set Root Directory to `nextjs`.
2. Connect a **dedicated** Neon Postgres database using the Vercel Marketplace Storage integration. Choose a suitable free tier for personal testing or a commercial plan if used in business. Verify that the project's Production environment includes `DATABASE_URL` (or `POSTGRES_URL`). Do not paste credentials in GitHub or chat. Use a connection string with TLS verification enabled.
3. Deploy the reviewed commit. The app creates its six tables on the first database-backed request; no manual SQL import. A fresh database is recommended. Real PHP ledger data is **not** migrated automatically. If data exists, export/back up the original DB and use a separately reviewed migration.
4. Open the HTTPS deployment and test with fake data before real customer use: signup/login, add customer, add credit, partial collection, check balance, edit and delete mistaken transactions, customer balance PDF/WhatsApp receipt, filters, CSV, logout and account isolation.
5. Turn on database backups and review account security and data retention before production use.

## Local development
Install dependencies via `npm ci`. Configure a dedicated non-production PostgreSQL database with `DATABASE_URL` in `.env.local`; never commit it. Then run `npm run dev`. Test with `npm test` and build with `npm run build`.

The app uses signed-in server-side access, salted password hashes, random hashed database sessions, SQL parameters, same-origin checks, integer minor units, atomic transaction writes and account-scoped queries. The service worker caches only public assets; optional local ledger copies are encrypted in IndexedDB. Not a substitute for regulated accounting software.

## Notes
- Initial login and account changes need an internet connection. New ledger entries can be recorded offline after preparing a trusted device.
- No default accounts, fake records, or production secrets are included.
- In the customer's WhatsApp, only the explicitly selected cumulative customer balance receipt is shared; no data is sent until the user chooses the recipient and sends the message.
- Vercel Hobby is intended for personal, non-commercial use; commercial usage must use an appropriate Vercel plan.

## Customer khata corrections
History is grouped by customer. Edits and deletions update the running balance in one database transaction, preserving original recording order. Changes that would leave a historically overpaid khata are blocked. Deleted entries are hidden from active reports; their original records and revision snapshots are retained in the database for recovery if necessary. Customers with active history cannot be deleted automatically. Existing databases upgrade additively (no destructive migration). The PDF and WhatsApp receipt summarize the full active customer balance, not just the current page of history.

## Free ledger
- No admin panel, trials, subscriptions or payment collection. Existing registered accounts remain normal shop accounts. Former admin and payment endpoints are disabled. Older trial metadata never blocks new ledger entries.
- Existing database tables and historical records are preserved. No admin/billing environment variables are required or read by the application. Legacy client responses report free access.
- Vercel Hobby remains for personal, non-commercial testing; no paid plan is enabled.

## Same dashboard, online or offline (mobile / PWA)

- Sign in online and tap **Enable offline** on the original dashboard on a personal, trusted phone. Wait for **Offline ready**. No separate account, screen or password is needed. Install/bookmark the usual app URL. Keep the phone screen-locked: anyone who can use its unlocked browser profile can open the offline copy.
- The public dashboard shell and its assets are cached by the service worker; no API responses, session tokens or customer data are cached by it. Private balances, recent history and pending writes are stored in IndexedDB, encrypted with a non-extractable, device-bound AES-GCM key. This is device-local encryption, not an independent password lock. Signing out online removes the ready copy, once pending changes are synced. A verified change of account never exposes another shop's copy and preserves its unsynced data until that shop signs in again.
- Customer creation, new Udhar/Wasooli, cached customer histories/filters, balance PDF and cached CSV all work in the original dashboard offline. Complete customer balances are included as of the last sync; offline history contains up to 500 recent transactions (fewer for very large snapshots). Cached/pending receipts are labelled. Existing transaction/customer edits and deletes, account settings, initial login and WhatsApp transmission require internet. Edit/delete and sign-out require pending changes to be synced first.
- Every new customer/entry on an enabled device is committed to encrypted phone storage and shown immediately before any network request; the background sync has a separate lock so even a stalled Wi-Fi/API cannot delay saving a new entry. Pending records are synced in order with per-account idempotency keys, bounded atomic batches and transactional acknowledgements. Automatic sync runs while the dashboard is open and when it reconnects. If another device changed the balance or deleted a customer, a rejected batch stays in local storage and is labelled. Save a CSV before intentionally removing a rejected transaction and re-entering the corrected value. In-flight operations are never silently discarded.
- Do not clear browser storage, uninstall or change phones until pending operations are synced. Device loss or browser storage eviction can lose unsynced records. The device-bound copy is not a portable encrypted backup; export CSV and keep server backups. Offline access is for a trusted device, not shared/public phones. Remove the copy in Settings once synced if no longer needed.
- The old /offline URL redirects to the normal dashboard for new users. If a device has an older password-encrypted copy, the recovery link retains its existing data and original password, so you can sync and remove it in Device before enabling the unified dashboard. The old route is recovery-only; no new offline setup password is needed. Existing encrypted backups can be recovered via Settings. Connect online first to update the app shell.

## Private aggregate statistics
- The unlisted /stats page requires a random 32-byte (64 lowercase hex characters) server-only DU_STATS_LINK_KEY. Configure the production variable as sensitive. Do not commit it or put it in a NEXT_PUBLIC variable.
- The owner opens the private stats link once with the key as the URL fragment (the part after #). It is exchanged for a signed, HttpOnly, same-site, seven-day cookie and removed from the address bar. No additional email or password is required. Never share this link; rotate the key and redeploy to revoke all older links and sessions. Open the private link again after the session expires.
- The stats API rejects unauthenticated requests before querying the database. It displays only aggregate registration and synced ledger counts/totals, excluding soft-deleted entries or customers. Offline pending changes appear after server sync. No individual account or customer data is returned. The page and API are not cached or indexed.
