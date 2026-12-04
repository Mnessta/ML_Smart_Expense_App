-- Supabase SQL Schema for ML Smart Expense Tracker
-- Run this in Supabase SQL Editor

-- Enable UUID extension
create extension if not exists "pgcrypto";

-- HTTP from Postgres (queue email to Edge Function). Enable in Dashboard → Database → Extensions if needed.
create extension if not exists pg_net;

-- Expenses table
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,                 -- supabase auth user id
  amount numeric not null
    constraint expenses_amount_range_check check (amount > 0 and amount <= 999999999),
  category text not null,
  payment text,
  note text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  synced boolean default true   -- server rows are synced
);

-- Budgets table
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  category text not null,
  limit_amount numeric not null
    constraint budgets_limit_positive_check check (
      limit_amount > 0
      and limit_amount::text not in ('NaN', 'Infinity', '-Infinity')
    ),
  period_start date not null,
  period_end date not null,
  created_at timestamptz default now()
);

-- Finance table for dashboard values
create table public.finance (
  id integer not null default 1,
  balance numeric not null default 0,
  daily_spending numeric not null default 0,
  savings numeric not null default 0,
  user_id uuid, -- Optional: can be null for global finance or linked to user
  updated_at timestamptz default now(),
  constraint finance_balance_finite_check
    check (balance::text not in ('NaN', 'Infinity', '-Infinity')),
  constraint finance_daily_spending_finite_check
    check (daily_spending::text not in ('NaN', 'Infinity', '-Infinity')),
  constraint finance_savings_finite_check
    check (savings::text not in ('NaN', 'Infinity', '-Infinity'))
);

-- Create indexes for better query performance
create index idx_expenses_user_id on public.expenses(user_id);
create index idx_expenses_created_at on public.expenses(created_at);
create index idx_budgets_user_id on public.budgets(user_id);
create index idx_finance_user_id on public.finance(user_id);
create unique index finance_user_id_id_key
  on public.finance(user_id, id)
  where user_id is not null;

-- Enable Row Level Security (RLS)
alter table public.expenses enable row level security;
alter table public.budgets enable row level security;
alter table public.finance enable row level security;

-- RLS Policies for expenses
-- Allow users to see only their own expenses
create policy "Users can view own expenses"
  on public.expenses for select
  using (auth.uid() = user_id);

-- Allow users to insert their own expenses
create policy "Users can insert own expenses"
  on public.expenses for insert
  with check (auth.uid() = user_id);

-- Allow users to update their own expenses
create policy "Users can update own expenses"
  on public.expenses for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Allow users to delete their own expenses
create policy "Users can delete own expenses"
  on public.expenses for delete
  using (auth.uid() = user_id);

-- RLS Policies for budgets
-- Allow users to see only their own budgets
create policy "Users can view own budgets"
  on public.budgets for select
  using (auth.uid() = user_id);

-- Allow users to insert their own budgets
create policy "Users can insert own budgets"
  on public.budgets for insert
  with check (auth.uid() = user_id);

-- Allow users to update their own budgets
create policy "Users can update own budgets"
  on public.budgets for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Allow users to delete their own budgets
create policy "Users can delete own budgets"
  on public.budgets for delete
  using (auth.uid() = user_id);

-- Finance rows are private to the authenticated owner. Legacy rows with no
-- user_id remain inaccessible until their ownership is verified.
create policy "Users can view own finance"
  on public.finance for select to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own finance"
  on public.finance for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own finance"
  on public.finance for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own finance"
  on public.finance for delete to authenticated
  using (auth.uid() = user_id);

-- Password reset OTP table
create table if not exists public.password_resets (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  otp_hash text not null,
  expires_at timestamptz not null,
  used boolean not null default false,
  attempt_count integer not null default 0,
  delivery_request_id bigint,
  created_at timestamptz not null default now()
);
alter table public.password_resets
  add column if not exists delivery_request_id bigint;

create index if not exists idx_password_resets_email on public.password_resets(email);
create index if not exists idx_password_resets_expires_at on public.password_resets(expires_at);
create index if not exists idx_password_resets_email_created_at
  on public.password_resets(email, created_at desc);

alter table public.password_resets enable row level security;

-- Keep this table server-only. Access it through SECURITY DEFINER RPC functions.
drop policy if exists "No direct access to password_resets" on public.password_resets;
create policy "No direct access to password_resets"
  on public.password_resets
  for all
  using (false)
  with check (false);
revoke all on table public.password_resets
  from public, anon, authenticated, service_role;

create or replace function public.request_password_reset_otp(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, extensions, public, auth, pg_temp
as $$
declare
  v_otp text;
  v_random_bytes bytea;
  v_edge_url text;
  v_expected_edge_url constant text := 'https://wqprcibamipkzjstkuaj.supabase.co/functions/v1/send-password-reset-otp';
  v_internal_secret text;
  v_user_id uuid;
  v_recent_requests integer;
  v_reset_id uuid;
  v_delivery_request_id bigint;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_message constant text := 'If an account exists for that email, a reset code will be sent.';
begin
  if v_email = '' then
    return jsonb_build_object('success', true, 'message', v_message);
  end if;

  -- Check delivery configuration before looking up the account so its response
  -- does not depend on whether the email is registered.
  begin
    select ds.decrypted_secret into v_edge_url
    from vault.decrypted_secrets ds
    where ds.name = 'otp_mail_edge_url'
    limit 1;

    select ds.decrypted_secret into v_internal_secret
    from vault.decrypted_secrets ds
    where ds.name = 'otp_mail_internal_secret'
    limit 1;

    if v_edge_url is null
       or length(btrim(v_edge_url)) = 0
       or v_internal_secret is null
       or length(btrim(v_internal_secret)) = 0 then
      raise exception 'OTP email delivery is not configured.';
    end if;

    if lower(btrim(v_edge_url)) <> lower(v_expected_edge_url) then
      raise exception 'OTP email delivery is not configured.';
    end if;
  exception
    when undefined_table or undefined_function then
      raise exception 'Password reset is temporarily unavailable. Please try again later.';
  end;

  select u.id into v_user_id
  from auth.users u
  where lower(u.email) = v_email
  limit 1
  for update;

  if v_user_id is null then
    return jsonb_build_object('success', true, 'message', v_message);
  end if;

  select count(*) into v_recent_requests
  from public.password_resets r
  where r.email = v_email
    and r.created_at >= now() - interval '1 hour';

  if v_recent_requests >= 3 then
    return jsonb_build_object('success', true, 'message', v_message);
  end if;

  v_random_bytes := gen_random_bytes(4);
  v_otp := lpad((
    (
      get_byte(v_random_bytes, 0)::bigint * 16777216
      + get_byte(v_random_bytes, 1)::bigint * 65536
      + get_byte(v_random_bytes, 2)::bigint * 256
      + get_byte(v_random_bytes, 3)::bigint
    ) % 1000000
  )::text, 6, '0');

  update public.password_resets
    set used = true
    where email = v_email and used = false;

  insert into public.password_resets (email, otp_hash, expires_at, used)
  values (
    v_email,
    crypt(v_otp, gen_salt('bf', 12)),
    now() + interval '10 minutes',
    false
  )
  returning id into v_reset_id;

  begin
    v_delivery_request_id := net.http_post(
      url := btrim(v_edge_url),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-internal-secret', btrim(v_internal_secret)
      ),
      body := jsonb_build_object('email', v_email, 'otp', v_otp)
    );
    if v_delivery_request_id is null then
      raise exception 'OTP email could not be queued.';
    end if;
    update public.password_resets
      set delivery_request_id = v_delivery_request_id
      where id = v_reset_id;
  exception
    when undefined_table or undefined_function then
      raise exception 'Password reset is temporarily unavailable. Please try again later.';
  end;

  return jsonb_build_object('success', true, 'message', v_message);
end;
$$;

create or replace function public.password_reset_delivery_status(
  p_request_id bigint
)
returns smallint
language sql
stable
security definer
set search_path = pg_catalog, net, pg_temp
as $$
  -- No response row means pg_net has not completed this request yet.
  select case
    when response.status_code = 200 and response.error_msg is null then 1
    else -1
  end::smallint
  from net._http_response response
  where response.id = p_request_id
  limit 1;
$$;
revoke all on function public.password_reset_delivery_status(bigint)
  from public, anon, authenticated;

create or replace function public.verify_password_reset_otp(p_email text, p_otp text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, extensions, public, auth, pg_temp
as $$
declare
  v_row public.password_resets%rowtype;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_attempt_count integer;
  v_delivery_status smallint;
  v_message constant text := 'Invalid or expired reset code.';
begin
  select *
  into v_row
  from public.password_resets
  where email = v_email
    and used = false
  order by created_at desc, id desc
  limit 1
  for update;

  if not found then
    return jsonb_build_object('success', false, 'verified', false, 'message', v_message);
  end if;

  if v_row.expires_at <= now() or v_row.attempt_count >= 5 then
    update public.password_resets set used = true where id = v_row.id;
    return jsonb_build_object('success', false, 'verified', false, 'message', v_message);
  end if;

  if v_row.delivery_request_id is null then
    update public.password_resets set used = true where id = v_row.id;
    return jsonb_build_object('success', false, 'verified', false, 'message', v_message);
  end if;

  v_delivery_status := public.password_reset_delivery_status(
    v_row.delivery_request_id
  );
  if v_delivery_status is null then
    return jsonb_build_object('success', false, 'verified', false, 'message', v_message);
  elsif v_delivery_status <> 1 then
    update public.password_resets set used = true where id = v_row.id;
    return jsonb_build_object('success', false, 'verified', false, 'message', v_message);
  end if;

  if p_otp is null
     or p_otp !~ '^[0-9]{6}$'
     or crypt(p_otp, v_row.otp_hash) <> v_row.otp_hash then
    v_attempt_count := v_row.attempt_count + 1;
    update public.password_resets
      set attempt_count = v_attempt_count,
          used = (v_attempt_count >= 5)
      where id = v_row.id;
    return jsonb_build_object('success', false, 'verified', false, 'message', v_message);
  end if;

  return jsonb_build_object('success', true, 'verified', true);
end;
$$;

drop function if exists public.reset_password_with_otp(text, text, text);

create or replace function public.claim_password_reset_otp(
  p_email text,
  p_otp text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, extensions, public, auth, pg_temp
as $$
declare
  v_row public.password_resets%rowtype;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_attempt_count integer;
  v_delivery_status smallint;
  v_user_id uuid;
begin
  select *
  into v_row
  from public.password_resets
  where email = v_email
    and used = false
  order by created_at desc, id desc
  limit 1
  for update;

  if not found then
    return null;
  end if;

  if v_row.expires_at <= now() or v_row.attempt_count >= 5 then
    update public.password_resets set used = true where id = v_row.id;
    return null;
  end if;

  if v_row.delivery_request_id is null then
    update public.password_resets set used = true where id = v_row.id;
    return null;
  end if;

  v_delivery_status := public.password_reset_delivery_status(
    v_row.delivery_request_id
  );
  if v_delivery_status is null then
    return null;
  elsif v_delivery_status <> 1 then
    update public.password_resets set used = true where id = v_row.id;
    return null;
  end if;

  if p_otp is null
     or p_otp !~ '^[0-9]{6}$'
     or crypt(p_otp, v_row.otp_hash) <> v_row.otp_hash then
    v_attempt_count := v_row.attempt_count + 1;
    update public.password_resets
      set attempt_count = v_attempt_count,
          used = (v_attempt_count >= 5)
      where id = v_row.id;
    return null;
  end if;

  update public.password_resets
    set used = true
    where id = v_row.id;

  select u.id into v_user_id
  from auth.users u
  where lower(u.email) = v_email
  limit 1;

  return v_user_id;
end;
$$;

revoke all on function public.request_password_reset_otp(text) from public;
revoke all on function public.password_reset_delivery_status(bigint) from public, anon, authenticated;
revoke all on function public.verify_password_reset_otp(text, text) from public;
revoke all on function public.claim_password_reset_otp(text, text) from public, anon, authenticated;
grant execute on function public.request_password_reset_otp(text) to anon, authenticated;
grant execute on function public.verify_password_reset_otp(text, text) to anon, authenticated;
grant execute on function public.claim_password_reset_otp(text, text) to service_role;









