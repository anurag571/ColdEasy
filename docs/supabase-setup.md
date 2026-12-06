# Supabase backend

The database for products, enquiries and orders. Schema follows build docs 05 (schema), 06 (API) and 07 (security). Zoho Books stays the financial record (doc 12 §13).

## What is in this slice

| Migration | Tables | Notes |
|---|---|---|
| `…080000_foundation.sql` | `admin_users`, `audit_log`, `app.settings` | Roles: owner, operations, marketing, support, reviewer, developer. Every admin permission needs MFA (`aal2`). Audit log is append-only. |
| `…080100_catalogue.sql` | `products`, `product_variants`, `product_specs`, `product_highlights`, `faqs` | Public reads published rows only. Prices in paise. |
| `…080200_leads.sql` | `contacts`, `consents`, `leads` | No public access. Forms will post to an Edge Function (next slice). |
| `…080300_orders.sql` | `orders`, `order_items` | No public access. Status moves are checked; only the payment webhook can set `paid` or `refunded`. |

`supabase/seed/10_catalogue.sql` loads the 6 products and 8 variants from `src/data/mock.ts` (official 3 Dec spec sheets). It runs once and skips itself if products already exist, so it can never overwrite prices edited later. Regenerate it with `npm run db:seed:generate` while mock.ts is still the source.

`supabase/tests/database/rls.test.sql` has 38 tests that act as anon, a stranger, each admin role, owner without MFA, and the developer in production vs staging.

### Rules the database enforces (not just the UI)

| Rule | Where |
|---|---|
| Public sees only published products, their variants, specs, highlights, FAQs | RLS |
| Public can never read contacts, leads, orders, audit log | RLS + no grants |
| Admin rights need an active `admin_users` row **and** an MFA session | `app.current_admin_role()` |
| Developer role = owner on staging; nothing in production unless the owner sets `access_expires_at` (break-glass) | `app.current_admin_role()` |
| Only the owner publishes or unpublishes a product | trigger |
| Operations can move a price by 10% at most; MRP, GST, HSN, SKU are owner-only | trigger |
| Marketing edits copy, specs, FAQs; cannot touch price, stock, orders, contacts | RLS |
| Support reads orders and only the leads assigned to them | RLS |
| Order amounts, address-linked ids, payment and invoice ids cannot be edited through the API | trigger |
| Nobody, including the owner, can mark an order paid through the API | trigger |
| The last active owner cannot be removed | trigger |
| Audit log never stores phone numbers, names, addresses or lead messages | trigger column lists |
| A `VITE_` variable holding a secret key fails the build | `vite.config.ts` |

## Local development

Needs Docker running.

```bash
npm install
npm run db:start          # starts Postgres, Auth, Studio; applies migrations + seed
npm run db:test           # RLS tests
npm run db:types          # regenerate src/lib/database.types.ts after a schema change
npm run db:reset          # wipe and rebuild local DB from migrations + seed
```

Copy `API_URL` and `PUBLISHABLE_KEY` from the `db:start` output into `.env.local` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Studio is at http://127.0.0.1:54323.

Schema changes: `npx supabase migration new <name>`, write SQL, `npm run db:reset`, `npm run db:test`, `npm run db:types`. Never edit a migration that has been pushed to staging or production; add a new one.

## Hosted projects

Two projects in ColdEasy's Supabase organisation, both in **Mumbai (ap-south-1)**. Region cannot be changed later.

| Project | Plan | Used by |
|---|---|---|
| `coldeasy-staging` | Free (pauses after 7 days idle; no backups) | cold-easy.vercel.app, previews |
| `coldeasy-prod` | Pro, before the first real order (backups, no pausing, MFA) | coldeasy.in |

### Dashboard settings (both projects)

1. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Admins are invited, there are no customer accounts.
2. **Authentication → Multi-Factor**: enable **TOTP (authenticator app)**. Without it no admin can reach `aal2`, so no admin permission works.
3. **Authentication → URL Configuration**: add these redirect URLs on staging.
   - `http://localhost:3000/**`
   - `https://cold-easy.vercel.app/**`
   Site URL can stay `https://cold-easy.vercel.app`. Invite and sign-in links are read before the hash router and then sent to `#/admin`. Prod stays `https://coldeasy.in` and `https://www.coldeasy.in` only. No localhost in prod.
4. **Authentication → Passwords**: minimum 12 characters, lower + upper + digits.
5. **Project Settings → Data API**: exposed schemas = `public` only (default). Do not expose `app`.
6. **Project Settings → API Keys**: use the **Publishable** key in the site. The **Secret** key is for Edge Functions only and never leaves Supabase.

### Push the schema (run on your machine, not in chat)

```bash
npx supabase login                               # opens the browser, no password typed here
npx supabase link --project-ref <staging-ref>    # asks for the DB password in the terminal
npx supabase db push --dry-run                   # shows the 4 migrations it will apply
npx supabase db push --include-seed              # applies migrations + catalogue seed
```

The project ref is the `xxxx` in `https://xxxx.supabase.co`. Then mark staging as staging (SQL editor):

```sql
update app.settings set environment = 'staging';
```

Production keeps the default `'production'`. Do the same push to `coldeasy-prod` only when we are ready to launch; prod must not get migrations that staging has not run first.

### Site env vars

Vercel (staging) → Project → Settings → Environment Variables, for Production and Preview:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://<staging-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the `sb_publishable_…` key |

Redeploy afterwards: Vite bakes these in at build time. Cloudflare Pages takes the same two names later.

### First owner

1. Authentication → Users → **Invite user** with the owner's email.
2. SQL editor:

```sql
insert into public.admin_users (id, full_name, role)
select id, 'Owner Name', 'owner' from auth.users where email = 'owner@coldeasy.in';
```

3. The owner opens the invite email. The link lands on `#/admin` (staff account page): set a password, then scan the QR code with an authenticator app and type the 6-digit code. Until MFA is on, the account has no admin rights (by design).

Sign-in later: `https://<site>/#/admin` → email + password → authenticator code. "Forgot password" sends a reset link with `redirectTo` set to `/#/admin`. Staging already allows that, because Authentication → URL Configuration includes `https://cold-easy.vercel.app/**`.

### How auth links reach the site

Supabase sends people back with the result in the URL: `#access_token=…` (dashboard invites), `?code=…` (reset links started from the site) or `#error=…` (expired or used links). The site routes on the hash, so `src/lib/authRedirect.ts` reads these in `main.tsx` before the router runs, removes the tokens from the address bar and history, sets up the session, and sends the person to `#/admin`. Invite links are single-use and expire after 24 hours; an expired one shows a clear message instead of a 404.

The Redirect URLs list must allow the site with a wildcard, e.g. `https://cold-easy.vercel.app/**`, or Supabase falls back to the Site URL.

Delivery-team accounts use role `developer`. On production they have no rights unless the owner sets `access_expires_at` to a time in the next few hours.

## Lead capture

Public forms post to two Edge Functions, `signup` and `enquiry`. They check the origin, a honeypot, a minimum time on the form, Cloudflare Turnstile, a Zod schema, and three rate limits, then call `submit_lead` with the service role. The browser only sends the publishable key. `verify_jwt` is off because that key is not a JWT.

Local:

```bash
cp supabase/functions/.env.local.example supabase/functions/.env.local
npm run db:start
npm run fn:serve
```

Set `VITE_SUPABASE_URL` to `http://127.0.0.1:54321`, `VITE_SUPABASE_PUBLISHABLE_KEY` from `supabase start`, and `VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA`.

Deploy, after `supabase link` to the intended project:

```bash
supabase functions deploy signup --no-verify-jwt --use-api --import-map supabase/functions/deno.json
supabase functions deploy enquiry --no-verify-jwt --use-api --import-map supabase/functions/deno.json
supabase secrets set \
  ALLOWED_ORIGINS='https://cold-easy.vercel.app,https://coldeasy.in,https://www.coldeasy.in' \
  APP_ENV='production' \
  RATE_LIMIT_SALT='replace-with-a-long-random-string' \
  TURNSTILE_SECRET='replace-with-the-turnstile-secret' \
  SITE_URL='https://cold-easy.vercel.app' \
  RESEND_API_KEY='' \
  LEAD_NOTIFY_FROM='' \
  LEAD_ALERTS_CRON_SECRET='replace-with-a-long-random-string' \
  STAGING_ALERT_TO='' \
  LEAD_ALERT_FALLBACK_TO='' \
  ALERT_BURST_LIMIT='30'
```

`APP_ENV=production` refuses to run without `TURNSTILE_SECRET`. Leave the Resend values empty until outbound mail is ready; a missed alert never fails the form. The outbox retries it. Staff read leads at `#/admin/leads`. The owner manages who is emailed at `#/admin/settings/alerts`.

Deploy the alert sender with the same import map. `verify_jwt` stays off: only the cron secret can call it.

```bash
supabase functions deploy lead-alerts --no-verify-jwt --use-api --import-map supabase/functions/deno.json
```

## Lead alerts

A trigger writes `public.lead_alerts` in the same transaction as the lead. The enquiry function tries to send immediately. `supabase/sql/schedule-lead-alerts.sql` is run by hand in the SQL editor (once per project, not as a migration) so a sweeper retries anything still unsent every 5 minutes and a digest goes out at 09:00 IST. Signup and “notify me” are counts in that digest, not their own emails.

The email may include the ref, lead type, product name, quantity, state, when it arrived, and a link to `#/admin/leads?ref=…`. It never includes a name, mobile, email, pincode, district, organisation, message, answers, UTM, or IP. Contact details stay in the admin.

Recipients are rows in `public.alert_recipients`, not function secrets. When `app.settings.environment` is not `production`, every message goes only to `STAGING_ALERT_TO` and the subject starts with `[STAGING]`, whatever the table says. `LEAD_ALERT_FALLBACK_TO` is used in production only when a route has no active recipient and the escalation route is empty too.

To stop the jobs:

```sql
select cron.unschedule('lead-alerts-sweep');
select cron.unschedule('lead-alerts-digest');
```

Before the Cloudflare nameserver cutover, recreate the Resend records. See `docs/dns-cutover.md`.

## Payments

Checkout stays closed until `public.shop_settings.checkout_enabled` is set to true. That is the launch switch. The seeded shipping is flat ₹250, free above ₹5,000 (`TODO(client)`).

Use Razorpay test keys on staging and live keys only on production. Set these function secrets (never a `VITE_` name): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENTS_CRON_SECRET`. Checkout returns the key id to the browser because Razorpay Checkout needs it. The key secret, webhook secret, and service role key stay on the server.

Webhook URL: `https://<ref>.supabase.co/functions/v1/razorpay-webhook`. Tick `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, and `refund.failed`.

Run `supabase/sql/schedule-payments-sweep.sql` by hand (once per project, not a migration) after saving Vault secrets `payments_sweep_url` and `payments_cron_secret`. It asks Razorpay about orders stuck in verifying or pending payment, then expires unpaid orders past their window. To stop it: `select cron.unschedule('payments-sweep');`

To open checkout:

```sql
update public.shop_settings set checkout_enabled = true where id = 1;
```

A variant also needs `price_paise`, `gst_rate_bps`, and `hsn_code` before it can be sold. The function returns `not_sellable` rather than guessing tax.

## Not in this slice

| Next | Why it matters |
|---|---|
| `serviceable_pincodes` | Checkout accepts every Indian pincode for now (`TODO(pincodes)`) |
| `product_media` + storage buckets with provenance; `product_ratings` with evidence | Images still come from `/public`; ratings are unsourced so they are not seeded |
| Pages reading the catalogue from Supabase instead of mock.ts | Until then the DB and mock.ts can drift; edit both or neither |
| `zoho_item_map`, `accounting_sync` | Invoices in Zoho Books |
| Claims register in the DB; highlights linked to approved claims | "3.5x", "12 °C", "90%" are not substantiated yet |
