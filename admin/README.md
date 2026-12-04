# ML Smart Expense Admin

A separate React/Vite admin application for the ML Smart Expense Track Supabase project. It uses the Supabase anon key in the browser; it does not use or require a service-role key.

## Requirements

- Node.js 20.19+ or 22.12+ and npm (required by the Vite 8 toolchain)
- Access to the Supabase SQL Editor for the project
- An existing Supabase Auth account to bootstrap as the first administrator

## Supabase setup

Before changing an existing project, take a Supabase backup/export and review the legacy rows. Do not assign owners to `finance` rows with a null `user_id` unless you can verify ownership from an independent source. The migration preserves those rows and gives admins read access; it does not expose them to ordinary users.

Use read-only preflight queries to identify data that needs review:

```sql
select count(*) as finance_rows_without_owner
from public.finance
where user_id is null;

select count(*) as invalid_expenses
from public.expenses
where amount <= 0 or amount > 999999999;

select count(*) as invalid_budgets
from public.budgets
where limit_amount <= 0
   or limit_amount::text in ('NaN', 'Infinity', '-Infinity');
```

The migration installs amount/limit checks as `NOT VALID` on existing tables. This preserves current records while enforcing the rules on new or changed rows. Review and reconcile any pre-existing invalid values before validating those constraints.

1. In Supabase **SQL Editor**, run [`../supabase/admin_setup.sql`](../supabase/admin_setup.sql).
2. Create the first admin only after that account has signed up. Run the bootstrap insert at the bottom of the SQL file after replacing the email with the exact account email:

   ```sql
   insert into public.admins (user_id)
   select id from auth.users
   where lower(email) = lower('you@example.com')
   on conflict (user_id) do nothing;
   ```

3. This migration adds the `flagged` expense field, administrator RPCs, admin-only read policies, server-side value checks, and OTP attempt/request limits. It also removes all existing `finance` policies and replaces them with owner-scoped policies and admin read access.
4. Existing finance rows are preserved. Rows whose `user_id` is `NULL` remain inaccessible to ordinary signed-in users; the migration does not guess their owner. The old global `id` primary key is replaced by a unique `(user_id, id)` index for owned rows, so each account can keep using `id = 1`. Flutter's current finance restore query is filtered to `id = 1`; with RLS it sees at most its own row. New finance rows must set `user_id` to the authenticated user's UUID.
5. The custom password-reset OTP flow now returns a non-enumerating response, limits requests to three per account per hour, and invalidates a code after five incorrect attempts. Set the Supabase Auth password minimum to 12 characters as well, so native recovery/API paths enforce the same policy.

## Run locally

From the repository root in PowerShell:

```powershell
Set-Location admin
Copy-Item .env.example .env.local
```

Set the following values in `admin/.env.local` using **Supabase → Project Settings → API**:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY
```

Use the anon/publishable key only. Never put a `service_role` key in this app or in a `VITE_` variable. Then run:

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite. Sign in with an admin account. If an account is not an administrator, the panel signs it out and shows the access-denied screen.

## Make another user an admin

An existing admin can use **Overview → Add admin**. The app calls the `add_admin(email)` RPC, which checks the caller's role and matches an existing Auth account. Alternatively, bootstrap the first admin by running the SQL insert above. Do not grant roles by exposing direct write access to the `admins` table.

## Deploy

Set the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the hosting provider, and deploy the `admin/` directory as the project root.

### Vercel

Import the repository, set **Root Directory** to `admin`, use the Vite defaults (`npm install` and `npm run build`), and add both environment variables for the desired deployment environments.

### Netlify

Set the base directory to `admin`, build command to `npm run build`, and publish directory to `dist`. Add both environment variables in **Site configuration → Environment variables** before deploying.

After deployment, add the deployed admin URL to any applicable Supabase Auth redirect/site URL configuration. The admin interface itself does not require the service-role key or a privileged Edge Function.

## Security and RLS verification

The admin app requires a successful `is_admin()` RPC before rendering any admin pages. Every report RPC checks the caller's role; direct table reads and writes remain subject to RLS. To verify the migration in your Supabase project:

1. Sign in as a regular account and query `expenses`, `budgets`, and `finance` from the client. Only rows with that account's `user_id` should be visible. A `finance` row with `user_id IS NULL` should not be visible.
2. As that same account, try selecting another account's known expense/budget/finance row ID and updating an expense flag. The other row should not be returned or modified.
3. Sign in as the bootstrapped admin: `is_admin()` should return `true`, and the admin app should show aggregate reports and allow `flagged`/`note` updates on expenses.
4. Repeat step 1 after the migration to confirm the Flutter client's user-owned expense and budget flows remain available. No Flutter code or behavior is changed by this admin app.

The project is not connected to a live Supabase database during local builds, so the RLS checks above must be performed against your own Supabase project.
