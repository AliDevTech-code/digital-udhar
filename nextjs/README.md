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
- Initial login, subscription and account changes need an internet connection. New ledger entries can be recorded offline after preparing a trusted device.
- No default accounts, fake records, or production secrets are included.
- In the customer's WhatsApp, only the explicitly selected cumulative customer balance receipt is shared; no data is sent until the user chooses the recipient and sends the message.
- Vercel Hobby is intended for personal, non-commercial use; commercial usage must use an appropriate Vercel plan.

## Customer khata corrections
History is grouped by customer. Edits and deletions update the running balance in one database transaction, preserving original recording order. Changes that would leave a historically overpaid khata are blocked. Deleted entries are hidden from active reports; their original records and revision snapshots are retained in the database for recovery by an administrator. Customers with active history cannot be deleted automatically. Existing databases upgrade additively (no destructive migration). The PDF and WhatsApp receipt summarize the full active customer balance, not just the current page of history.

## Subscription and administration
- Configure `DU_ADMIN_EMAIL` to an email you personally control. If no account exists, use the first-time admin setup below. It is server-only; signup of that reserved email is blocked. Do not use someone else's address and never share your password. Admin can view account/billing metadata, not other shops' ledger contents.
- `DU_SUBSCRIPTION_MODE=disabled` keeps the existing free app unchanged. `test` enables a separate simulated subscription ledger; no real payment instructions or recipient are shown. The Vercel Hobby plan is for personal/non-commercial testing only. Do not accept real subscriptions on Hobby.
- Only enable `live` after moving to suitable commercial hosting and adding the verified `DU_JAZZCASH_NUMBER` and `DU_JAZZCASH_NAME` as server-side environment variables. Test payment approvals never carry over to live mode. The 30-day trial starts when an already registered or new user first opens the app in the applicable mode. Existing data remains readable/exportable after expiry; customer and entry writes are blocked server-side until renewed.
- Payment requests contain only a normalized TID and the fixed monthly PKR 300 amount. Duplicate TIDs and multiple pending requests from one user are blocked. A TID alone is not proof of payment. Verify the incoming transfer in the receiving JazzCash account (amount, TID, payer) before approval. Approval atomically extends access by 30 days from the later of current expiry or now, and records reviewer, decision and date; no automated charges/transaction verification. Never request OTPs or PINs.

- Admin portal: open `/admin` directly and sign in using the existing registered admin email and account password. The link is not listed in the customer app menu, and admin authorization is checked server-side. Save the environment variable and redeploy before signing in.

- If you set the admin email before creating the account: generate a long random setup code with a password manager, save it in Production as a sensitive `DU_ADMIN_SETUP_CODE` environment variable, and redeploy. Open `/admin`, select First-time admin setup, enter that same email and setup code, and choose a separate new password (12+ characters). Only the exact configured email and code can create the missing account. Existing accounts are never overwritten. After creation remove the setup code from Vercel and redeploy. Do not share the code or password in chat or commit either to Git.

## Same dashboard, online or offline (mobile / PWA)

- Sign in online and tap **Enable offline** on the original dashboard on a personal, trusted phone. Wait for **Offline ready**. No separate account, screen or password is needed. Install/bookmark the usual app URL. Keep the phone screen-locked: anyone who can use its unlocked browser profile can open the offline copy.
- The public dashboard shell and its assets are cached by the service worker; no API responses, session tokens or customer data are cached by it. Private balances, recent history and pending writes are stored in IndexedDB, encrypted with a non-extractable, device-bound AES-GCM key. This is device-local encryption, not an independent password lock. Signing out online removes the ready copy, once pending changes are synced. A verified change of account never exposes another shop's copy and preserves its unsynced data until that shop signs in again.
- Customer creation, new Udhar/Wasooli, cached customer histories/filters, balance PDF and cached CSV all work in the original dashboard offline. Complete customer balances are included as of the last sync; offline history contains up to 500 recent transactions (fewer for very large snapshots). Cached/pending receipts are labelled. Existing transaction/customer edits and deletes, account settings, subscription actions, initial login and WhatsApp transmission require internet. Edit/delete and sign-out require pending changes to be synced first.
- Every new customer/entry on an enabled device is journaled locally before being sent. Pending records are synced in order with per-account idempotency keys, bounded atomic batches and transactional acknowledgements. Automatic sync runs while the dashboard is open and when it reconnects. If another device changed the balance or deleted a customer, a rejected batch stays in local storage and is labelled. Save a CSV before intentionally removing a rejected transaction and re-entering the corrected value. In-flight operations are never silently discarded.
- Do not clear browser storage, uninstall or change phones until pending operations are synced. Device loss or browser storage eviction can lose unsynced records. The device-bound copy is not a portable encrypted backup; export CSV and keep server backups. Offline access is for a trusted device, not shared/public phones. Remove the copy in Settings once synced if no longer needed.
- The old /offline URL redirects to the normal dashboard for new users. If a device has an older password-encrypted copy, the recovery link retains its existing data and original password, so you can sync and remove it in Device before enabling the unified dashboard. The old route is recovery-only; no new offline setup password is needed. Existing encrypted backups can be recovered via Settings. Connect online first to update the app shell.
