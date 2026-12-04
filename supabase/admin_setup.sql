-- Admin panel roles, reports, and least-privilege policies.
-- Safe to re-run. Apply this from the Supabase SQL Editor as a database owner.

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins
  add column if not exists created_at timestamptz not null default now();
alter table public.admins enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select exists (
    select 1 from public.admins a where a.user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

drop policy if exists "Admins can view own admin row" on public.admins;
create policy "Admins can view own admin row"
  on public.admins for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

alter table public.expenses
  add column if not exists flagged boolean not null default false;
update public.expenses set flagged = false where flagged is null;
alter table public.expenses alter column flagged set default false;
alter table public.expenses alter column flagged set not null;
alter table public.expenses
  add column if not exists updated_at timestamptz default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.expenses'::regclass
      and conname = 'expenses_amount_range_check'
  ) then
    alter table public.expenses
      add constraint expenses_amount_range_check
      check (amount > 0 and amount <= 999999999) not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.budgets'::regclass
      and conname = 'budgets_limit_positive_check'
  ) then
    alter table public.budgets
      add constraint budgets_limit_positive_check
      check (
        limit_amount > 0
        and limit_amount::text not in ('NaN', 'Infinity', '-Infinity')
      ) not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.finance'::regclass
      and conname = 'finance_balance_finite_check'
  ) then
    alter table public.finance
      add constraint finance_balance_finite_check
      check (balance::text not in ('NaN', 'Infinity', '-Infinity')) not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.finance'::regclass
      and conname = 'finance_daily_spending_finite_check'
  ) then
    alter table public.finance
      add constraint finance_daily_spending_finite_check
      check (daily_spending::text not in ('NaN', 'Infinity', '-Infinity')) not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.finance'::regclass
      and conname = 'finance_savings_finite_check'
  ) then
    alter table public.finance
      add constraint finance_savings_finite_check
      check (savings::text not in ('NaN', 'Infinity', '-Infinity')) not valid;
  end if;
end;
$$;

drop policy if exists "Admins read expenses" on public.expenses;
create policy "Admins read expenses"
  on public.expenses for select to authenticated
  using (public.is_admin());
drop policy if exists "Admins update expenses" on public.expenses;
create policy "Admins update expenses"
  on public.expenses for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins read budgets" on public.budgets;
create policy "Admins read budgets"
  on public.budgets for select to authenticated
  using (public.is_admin());

-- Existing finance rows keep their values and ids. Rows with no owner remain
-- private legacy rows; ownership is never guessed or assigned during migration.
-- Dropping the old global id PK lets each user retain the app's id=1 convention.
alter table public.finance add column if not exists user_id uuid;
alter table public.finance drop constraint if exists finance_pkey;
create unique index if not exists finance_user_id_id_key
  on public.finance (user_id, id)
  where user_id is not null;
alter table public.finance enable row level security;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'finance'
  loop
    execute format('drop policy %I on public.finance', policy_row.policyname);
  end loop;
end;
$$;

create policy "Users can view own finance"
  on public.finance for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Users can insert own finance"
  on public.finance for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "Users can update own finance"
  on public.finance for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "Users can delete own finance"
  on public.finance for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "Admins can read finance"
  on public.finance for select to authenticated
  using (public.is_admin());

alter table public.password_resets
  add column if not exists attempt_count integer not null default 0;
update public.password_resets
  set attempt_count = 0
  where attempt_count is null;
alter table public.password_resets
  alter column attempt_count set default 0,
  alter column attempt_count set not null;
alter table public.password_resets
  add column if not exists delivery_request_id bigint;
alter table public.password_resets enable row level security;
drop policy if exists "No direct access to password_resets"
  on public.password_resets;
create policy "No direct access to password_resets"
  on public.password_resets
  for all
  using (false)
  with check (false);
revoke all on table public.password_resets
  from public, anon, authenticated, service_role;
create index if not exists idx_password_resets_email_created_at
  on public.password_resets(email, created_at desc);

create table if not exists public.admin_user_flags (
  user_id uuid primary key references auth.users(id) on delete cascade,
  flagged boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.admin_user_flags enable row level security;
revoke all on public.admin_user_flags from public, anon, authenticated;

create or replace function public.add_admin(p_email text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  target_user_id uuid;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can grant admin access.';
  end if;
  if p_email is null or btrim(p_email) = '' then
    raise exception 'Email is required.';
  end if;

  select u.id into target_user_id
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
  limit 1;

  if target_user_id is null then
    raise exception 'No account exists for that email.';
  end if;

  insert into public.admins (user_id)
  values (target_user_id)
  on conflict (user_id) do nothing;
end;
$$;

drop function if exists public.admin_users();
create or replace function public.admin_users(
  p_limit integer default 50,
  p_offset integer default 0,
  p_search text default null
)
returns table(id uuid, email text, created_at timestamptz, expense_count bigint, total numeric)
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can list members.';
  end if;

  return query
  select u.id, u.email::text, u.created_at, count(e.id)::bigint,
         coalesce(sum(e.amount), 0)::numeric
  from auth.users u
  left join public.expenses e on e.user_id = u.id
  where p_search is null
     or btrim(p_search) = ''
     or u.email ilike '%' || btrim(p_search) || '%'
  group by u.id, u.email, u.created_at
  order by u.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.admin_user_count(p_search text default null)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare result bigint;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can count members.';
  end if;
  select count(*) into result
  from auth.users u
  where p_search is null or btrim(p_search) = ''
     or u.email ilike '%' || btrim(p_search) || '%';
  return result;
end;
$$;

create or replace function public.admin_dashboard_stats()
returns table(
  members bigint,
  total_expenses bigint,
  total_spent numeric,
  spent_this_month numeric,
  flagged_expenses bigint,
  average_expense numeric,
  synced_percent numeric
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view dashboard statistics.';
  end if;
  return query
  select
    (select count(*)::bigint from auth.users),
    count(e.id)::bigint,
    coalesce(sum(e.amount), 0)::numeric,
    coalesce(sum(e.amount) filter (
      where e.created_at >= date_trunc('month', now())
        and e.created_at < date_trunc('month', now()) + interval '1 month'
    ), 0)::numeric,
    count(e.id) filter (where e.flagged)::bigint,
    coalesce(avg(e.amount), 0)::numeric,
    coalesce(100.0 * count(e.id) filter (where coalesce(e.synced, false)) /
      nullif(count(e.id), 0), 0)::numeric
  from public.expenses e;
end;
$$;

create or replace function public.admin_expense_days(p_year integer, p_month integer)
returns table(day integer, expense_count bigint)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view expense activity.';
  end if;
  return query
  select extract(day from e.created_at)::integer, count(*)::bigint
  from public.expenses e
  where e.created_at >= make_date(p_year, p_month, 1)
    and e.created_at < (make_date(p_year, p_month, 1) + interval '1 month')
  group by extract(day from e.created_at)
  order by 1;
end;
$$;

drop function if exists public.admin_expense_months();
create or replace function public.admin_expense_months(
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  row_count bigint;
  row_data jsonb;
  safe_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
  safe_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view expense reports.';
  end if;

  select count(*) into row_count
  from (
    select 1
    from public.expenses e
    where e.created_at is not null
    group by extract(year from e.created_at), extract(month from e.created_at)
  ) grouped_months;

  select coalesce(jsonb_agg(to_jsonb(page_rows)), '[]'::jsonb) into row_data
  from (
    select extract(year from e.created_at)::integer as year,
           extract(month from e.created_at)::integer as month,
           count(*)::bigint as expense_count,
           count(*) filter (where coalesce(e.synced, false))::bigint as synced_count
    from public.expenses e
    where e.created_at is not null
    group by extract(year from e.created_at), extract(month from e.created_at)
    order by year desc, month desc
    limit safe_limit offset safe_offset
  ) page_rows;

  return jsonb_build_object('total', row_count, 'items', row_data);
end;
$$;

create or replace function public.admin_expenses_page(
  p_limit integer default 50,
  p_offset integer default 0,
  p_search text default null,
  p_filter text default 'all',
  p_category text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_large_threshold numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  row_count bigint;
  row_data jsonb;
  safe_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
  safe_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view expenses.';
  end if;

  select count(*) into row_count
  from public.expenses e
  where (p_search is null or btrim(p_search) = ''
         or e.category ilike '%' || btrim(p_search) || '%'
         or coalesce(e.note, '') ilike '%' || btrim(p_search) || '%')
    and (p_category is null or e.category = p_category)
    and (p_from is null or e.created_at >= p_from)
    and (p_to is null or e.created_at < p_to)
    and (coalesce(p_filter, 'all') <> 'flagged' or e.flagged)
    and (coalesce(p_filter, 'all') <> 'large'
         or e.amount >= coalesce(p_large_threshold, 0))
    and (coalesce(p_filter, 'all') <> 'recent'
         or e.created_at >= now() - interval '7 days');

  select coalesce(jsonb_agg(to_jsonb(page_rows)), '[]'::jsonb) into row_data
  from (
    select e.id, e.user_id, e.amount, e.category, e.payment, e.note,
           e.created_at, e.updated_at, e.synced, e.flagged
    from public.expenses e
    where (p_search is null or btrim(p_search) = ''
           or e.category ilike '%' || btrim(p_search) || '%'
           or coalesce(e.note, '') ilike '%' || btrim(p_search) || '%')
      and (p_category is null or e.category = p_category)
      and (p_from is null or e.created_at >= p_from)
      and (p_to is null or e.created_at < p_to)
      and (coalesce(p_filter, 'all') <> 'flagged' or e.flagged)
      and (coalesce(p_filter, 'all') <> 'large'
           or e.amount >= coalesce(p_large_threshold, 0))
      and (coalesce(p_filter, 'all') <> 'recent'
           or e.created_at >= now() - interval '7 days')
    order by e.created_at desc nulls last
    limit safe_limit offset safe_offset
  ) page_rows;

  return jsonb_build_object('total', row_count, 'items', row_data);
end;
$$;

create or replace function public.admin_expense_categories()
returns table(category text, expense_count bigint)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view expense categories.';
  end if;
  return query
  select e.category, count(*)::bigint
  from public.expenses e
  group by e.category
  order by count(*) desc, e.category
  limit 50;
end;
$$;

create or replace function public.admin_member_stats(p_user_id uuid)
returns table(
  total_expenses bigint,
  total_spent numeric,
  last_active timestamptz,
  top_category text,
  user_flagged boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view member statistics.';
  end if;
  return query
  select count(e.id)::bigint, coalesce(sum(e.amount), 0)::numeric,
         max(e.created_at),
         (select e2.category from public.expenses e2
          where e2.user_id = p_user_id group by e2.category
          order by sum(e2.amount) desc limit 1),
         coalesce((select f.flagged from public.admin_user_flags f
                   where f.user_id = p_user_id), false)
  from public.expenses e
  where e.user_id = p_user_id;
end;
$$;

create or replace function public.admin_member_categories(p_user_id uuid)
returns table(category text, amount numeric, expense_count bigint)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view member categories.';
  end if;
  return query
  select e.category, coalesce(sum(e.amount), 0)::numeric, count(*)::bigint
  from public.expenses e
  where e.user_id = p_user_id
  group by e.category
  order by sum(e.amount) desc
  limit 50;
end;
$$;

create or replace function public.admin_member_budgets(p_user_id uuid)
returns table(
  id uuid,
  category text,
  limit_amount numeric,
  period_start date,
  period_end date,
  spent numeric
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view member budgets.';
  end if;
  return query
  select b.id, b.category, b.limit_amount, b.period_start, b.period_end,
         coalesce(sum(e.amount), 0)::numeric
  from public.budgets b
  left join public.expenses e
    on e.user_id = b.user_id
   and e.category = b.category
   and e.created_at >= b.period_start
   and e.created_at < b.period_end + 1
  where b.user_id = p_user_id
  group by b.id, b.category, b.limit_amount, b.period_start, b.period_end
  order by b.period_start desc, b.category
  limit 50;
end;
$$;

create or replace function public.admin_budgets_page(
  p_limit integer default 50,
  p_offset integer default 0,
  p_search text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  row_count bigint;
  row_data jsonb;
  safe_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
  safe_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can view budgets.';
  end if;
  select count(*) into row_count
  from public.budgets b
  join auth.users u on u.id = b.user_id
  where p_search is null or btrim(p_search) = ''
     or u.email ilike '%' || btrim(p_search) || '%'
     or b.category ilike '%' || btrim(p_search) || '%';

  select coalesce(jsonb_agg(to_jsonb(page_rows)), '[]'::jsonb) into row_data
  from (
    select b.id, b.user_id, u.email, b.category, b.limit_amount,
           b.period_start, b.period_end, b.created_at,
           coalesce((
             select sum(e.amount)
             from public.expenses e
             where e.user_id = b.user_id and e.category = b.category
               and e.created_at >= b.period_start
               and e.created_at < b.period_end + 1
           ), 0)::numeric as spent
    from public.budgets b
    join auth.users u on u.id = b.user_id
    where p_search is null or btrim(p_search) = ''
       or u.email ilike '%' || btrim(p_search) || '%'
       or b.category ilike '%' || btrim(p_search) || '%'
    order by b.period_start desc, b.created_at desc
    limit safe_limit offset safe_offset
  ) page_rows;
  return jsonb_build_object('total', row_count, 'items', row_data);
end;
$$;

create or replace function public.admin_list(
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  row_count bigint;
  row_data jsonb;
  safe_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
  safe_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can list administrators.';
  end if;
  select count(*) into row_count from public.admins;
  select coalesce(jsonb_agg(to_jsonb(page_rows)), '[]'::jsonb) into row_data
  from (
    select a.user_id as id, u.email::text as email, a.created_at
    from public.admins a
    join auth.users u on u.id = a.user_id
    order by a.created_at desc
    limit safe_limit offset safe_offset
  ) page_rows;
  return jsonb_build_object('total', row_count, 'items', row_data);
end;
$$;

create or replace function public.admin_set_user_flag(p_user_id uuid, p_flagged boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only admins can flag members.';
  end if;
  if p_flagged then
    insert into public.admin_user_flags (user_id, flagged, updated_by, updated_at)
    values (p_user_id, true, auth.uid(), now())
    on conflict (user_id) do update
      set flagged = true, updated_by = auth.uid(), updated_at = now();
  else
    delete from public.admin_user_flags where user_id = p_user_id;
  end if;
end;
$$;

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
       or length(btrim(v_internal_secret)) = 0
       or lower(btrim(v_edge_url)) <> lower(v_expected_edge_url) then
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
  where email = v_email and used = false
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
  where email = v_email and used = false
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

  update public.password_resets set used = true where id = v_row.id;

  select u.id into v_user_id
  from auth.users u
  where lower(u.email) = v_email
  limit 1;

  return v_user_id;
end;
$$;

revoke all on function public.add_admin(text) from public, anon;
revoke all on function public.admin_users(integer, integer, text) from public, anon;
revoke all on function public.admin_user_count(text) from public, anon;
revoke all on function public.admin_dashboard_stats() from public, anon;
revoke all on function public.admin_expense_days(integer, integer) from public, anon;
revoke all on function public.admin_expense_months(integer, integer) from public, anon;
revoke all on function public.admin_expenses_page(integer, integer, text, text, text, timestamptz, timestamptz, numeric) from public, anon;
revoke all on function public.admin_expense_categories() from public, anon;
revoke all on function public.admin_member_stats(uuid) from public, anon;
revoke all on function public.admin_member_categories(uuid) from public, anon;
revoke all on function public.admin_member_budgets(uuid) from public, anon;
revoke all on function public.admin_budgets_page(integer, integer, text) from public, anon;
revoke all on function public.admin_list(integer, integer) from public, anon;
revoke all on function public.admin_set_user_flag(uuid, boolean) from public, anon;
revoke all on function public.request_password_reset_otp(text) from public, anon, authenticated;
revoke all on function public.password_reset_delivery_status(bigint) from public, anon, authenticated;
revoke all on function public.verify_password_reset_otp(text, text) from public, anon, authenticated;
revoke all on function public.claim_password_reset_otp(text, text) from public, anon, authenticated;

grant execute on function public.add_admin(text) to authenticated;
grant execute on function public.admin_users(integer, integer, text) to authenticated;
grant execute on function public.admin_user_count(text) to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;
grant execute on function public.admin_expense_days(integer, integer) to authenticated;
grant execute on function public.admin_expense_months(integer, integer) to authenticated;
grant execute on function public.admin_expenses_page(integer, integer, text, text, text, timestamptz, timestamptz, numeric) to authenticated;
grant execute on function public.admin_expense_categories() to authenticated;
grant execute on function public.admin_member_stats(uuid) to authenticated;
grant execute on function public.admin_member_categories(uuid) to authenticated;
grant execute on function public.admin_member_budgets(uuid) to authenticated;
grant execute on function public.admin_budgets_page(integer, integer, text) to authenticated;
grant execute on function public.admin_list(integer, integer) to authenticated;
grant execute on function public.admin_set_user_flag(uuid, boolean) to authenticated;
grant execute on function public.request_password_reset_otp(text) to anon, authenticated;
grant execute on function public.verify_password_reset_otp(text, text) to anon, authenticated;
grant execute on function public.claim_password_reset_otp(text, text) to service_role;

-- First administrator bootstrap, run once after a user has signed up:
-- insert into public.admins (user_id)
-- select id from auth.users where lower(email) = lower('you@example.com')
-- on conflict (user_id) do nothing;
