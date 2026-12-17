# Digital Udhar – Next.js edition

The app lives in the `nextjs/` directory of the Digital Udhar repository. Next.js App Router, React, Tailwind CSS, PostgreSQL and server-side accounts; no browser storage for ledger records.

## Vercel setup (one time)
1. Import the existing GitHub repository into a **new** Vercel project. Select Next.js and set Root Directory to `nextjs`.
2. Connect a **dedicated** Neon Postgres database using the Vercel Marketplace Storage integration. Choose a suitable free tier for personal testing or a commercial plan if used in business. Verify that the project's Production environment includes `DATABASE_URL` (or `POSTGRES_URL`). Do not paste credentials in GitHub or chat. Use a connection string with TLS verification enabled.
3. Deploy the reviewed commit. The app creates its six tables on the first database-backed request; no manual SQL import. A fresh database is recommended. Real PHP ledger data is **not** migrated automatically. If data exists, export/back up the original DB and use a separately reviewed migration.
4. Open the HTTPS deployment and test with fake data before real customer use: signup/login, add customer, add credit, partial collection, check balance, edit and delete mistaken transactions, customer balance PDF/WhatsApp receipt, filters, CSV, logout and account isolation.
5. Turn on database backups and review account security and data retention before production use.

## Local development
Install dependencies via `npm ci`. Configure a dedicated non-production PostgreSQL database with `DATABASE_URL` in `.env.local`; never commit it. Then run `npm run dev`. Test with `npm test` and build with `npm run build`.

The app uses signed-in server-side access, salted password hashes, random hashed database sessions, SQL parameters, same-origin checks, integer minor units, atomic transaction writes and account-scoped queries. It deliberately does not cache private records in a service worker. It is not designed to be an offline ledger or a substitute for regulated accounting software.

## Notes
- Initial login and database operations need an internet connection.
- No default accounts, fake records, or production secrets are included.
- In the customer's WhatsApp, only the explicitly selected cumulative customer balance receipt is shared; no data is sent until the user chooses the recipient and sends the message.
- Vercel Hobby is intended for personal, non-commercial use; commercial usage must use an appropriate Vercel plan.

## Customer khata corrections
History is grouped by customer. Edits and deletions update the running balance in one database transaction, preserving original recording order. Changes that would leave a historically overpaid khata are blocked. Deleted entries are hidden from active reports; their original records and revision snapshots are retained in the database for recovery by an administrator. Customers with active history cannot be deleted automatically. Existing databases upgrade additively (no destructive migration). The PDF and WhatsApp receipt summarize the full active customer balance, not just the current page of history.
