-- Finance department work activity: sessions, heartbeats, daily reports.
-- Tracks when finance users enter Banque / Caisse / Ventes / Achats, and for how long.

begin;

create table if not exists public.fin_work_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.sys_users (id) on delete cascade,
  module text not null
    check (module in ('banque', 'caisse', 'ventes', 'achats', 'finance_settings', 'app')),
  work_date date not null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text
    check (end_reason is null or end_reason in ('logout', 'idle', 'switch', 'cron', 'manual')),
  created_at timestamptz not null default now()
);

create index if not exists fin_work_sessions_user_day_idx
  on public.fin_work_sessions (user_id, work_date desc);
create index if not exists fin_work_sessions_day_idx
  on public.fin_work_sessions (work_date desc, module);
create index if not exists fin_work_sessions_open_idx
  on public.fin_work_sessions (user_id, module)
  where ended_at is null;

create table if not exists public.fin_work_daily_reports (
  id uuid primary key default gen_random_uuid(),
  work_date date not null unique,
  generated_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  user_count integer not null default 0,
  total_active_seconds integer not null default 0
);

alter table public.fin_work_sessions enable row level security;
alter table public.fin_work_daily_reports enable row level security;

-- Helpers -------------------------------------------------------------------

create or replace function public.fin_algiers_today()
returns date
language sql
stable
set search_path = public, pg_temp
as $$
  select (timezone('Africa/Algiers', now()))::date;
$$;

create or replace function public.fin_is_finance_manager(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.erp_is_super_admin(p_uid)
      or exists (
        select 1
        from public.sys_user_site_roles usr
        join public.sys_roles r on r.id = usr.role_id
        where usr.user_id = p_uid
          and r.code in ('ADMIN_FINANCE', 'GERANT')
      );
$$;

create or replace function public.fin_is_finance_team_user(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.sys_user_site_roles usr
    join public.sys_roles r on r.id = usr.role_id
    where usr.user_id = p_uid
      and r.code in ('SUPER_ADMIN', 'ADMIN_FINANCE', 'GERANT', 'COMPTABLE')
  );
$$;

-- Close stale open sessions (no heartbeat for 3 minutes)
create or replace function public.fin_work_close_stale(p_uid uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  update public.fin_work_sessions
  set
    ended_at = last_seen_at,
    end_reason = coalesce(end_reason, 'idle')
  where ended_at is null
    and last_seen_at < now() - interval '3 minutes'
    and (p_uid is null or user_id = p_uid);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Open or refresh a module session for the current user
create or replace function public.fin_work_ping(p_module text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_day date := public.fin_algiers_today();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_module is null or p_module not in ('banque', 'caisse', 'ventes', 'achats', 'finance_settings', 'app') then
    raise exception 'Module invalide';
  end if;

  perform public.fin_work_close_stale(v_uid);

  -- Close other open modules for this user (one active finance screen at a time)
  if p_module <> 'app' then
    update public.fin_work_sessions
    set
      ended_at = now(),
      end_reason = 'switch'
    where user_id = v_uid
      and ended_at is null
      and module <> p_module
      and module <> 'app';
  end if;

  select id into v_id
  from public.fin_work_sessions
  where user_id = v_uid
    and module = p_module
    and ended_at is null
  order by started_at desc
  limit 1;

  if v_id is not null then
    update public.fin_work_sessions
    set last_seen_at = now()
    where id = v_id;
    return v_id;
  end if;

  insert into public.fin_work_sessions (user_id, module, work_date, started_at, last_seen_at)
  values (v_uid, p_module, v_day, now(), now())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.fin_work_end(p_reason text default 'logout')
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
  v_uid uuid := auth.uid();
  v_reason text := coalesce(nullif(trim(p_reason), ''), 'logout');
begin
  if v_uid is null then
    return 0;
  end if;
  if v_reason not in ('logout', 'idle', 'switch', 'cron', 'manual') then
    v_reason := 'logout';
  end if;

  update public.fin_work_sessions
  set
    ended_at = now(),
    end_reason = v_reason,
    last_seen_at = greatest(last_seen_at, now())
  where user_id = v_uid
    and ended_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Aggregate one day into a stored report (service / managers)
create or replace function public.fin_work_build_daily_report(p_day date default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_day date := coalesce(p_day, public.fin_algiers_today() - 1);
  v_payload jsonb;
  v_user_count integer;
  v_total integer;
begin
  -- Cron (service_role) has no auth.uid(); interactive callers must be finance managers.
  if auth.uid() is not null and not public.fin_is_finance_manager() then
    raise exception 'Permission denied';
  end if;

  perform public.fin_work_close_stale(null);

  with team as (
    select distinct u.id, u.email, u.full_name, u.last_login_at
    from public.sys_users u
    where u.status = 'ACTIVE'
      and public.fin_is_finance_team_user(u.id)
  ),
  sess as (
    select
      s.user_id,
      s.module,
      min(s.started_at) as first_start,
      max(coalesce(s.ended_at, s.last_seen_at)) as last_activity,
      sum(
        greatest(
          0,
          extract(
            epoch from (coalesce(s.ended_at, s.last_seen_at) - s.started_at)
          )::integer
        )
      )::integer as seconds
    from public.fin_work_sessions s
    where s.work_date = v_day
    group by s.user_id, s.module
  ),
  per_user as (
    select
      t.id as user_id,
      coalesce(nullif(trim(t.full_name), ''), t.email) as name,
      t.email,
      t.last_login_at,
      coalesce(sum(s.seconds), 0)::integer as total_seconds,
      min(s.first_start) as first_activity_at,
      max(s.last_activity) as last_activity_at,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'module', s.module,
            'seconds', s.seconds,
            'first_start', s.first_start,
            'last_activity', s.last_activity
          )
          order by s.seconds desc
        ) filter (where s.module is not null),
        '[]'::jsonb
      ) as modules
    from team t
    left join sess s on s.user_id = t.id
    group by t.id, t.full_name, t.email, t.last_login_at
  )
  select
    jsonb_build_object(
      'work_date', v_day,
      'timezone', 'Africa/Algiers',
      'generated_at', now(),
      'users', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'user_id', p.user_id,
              'name', p.name,
              'email', p.email,
              'last_login_at', p.last_login_at,
              'first_activity_at', p.first_activity_at,
              'last_activity_at', p.last_activity_at,
              'total_seconds', p.total_seconds,
              'modules', p.modules
            )
            order by p.total_seconds desc, p.name
          )
          from per_user p
        ),
        '[]'::jsonb
      )
    ),
    (select count(*)::integer from per_user where total_seconds > 0),
    (select coalesce(sum(total_seconds), 0)::integer from per_user)
  into v_payload, v_user_count, v_total;

  insert into public.fin_work_daily_reports (work_date, generated_at, payload, user_count, total_active_seconds)
  values (v_day, now(), v_payload, v_user_count, v_total)
  on conflict (work_date) do update
  set
    generated_at = excluded.generated_at,
    payload = excluded.payload,
    user_count = excluded.user_count,
    total_active_seconds = excluded.total_active_seconds;

  return v_payload;
end;
$$;

-- RLS -----------------------------------------------------------------------

drop policy if exists fin_work_sessions_select on public.fin_work_sessions;
create policy fin_work_sessions_select on public.fin_work_sessions
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.fin_is_finance_manager()
  );

drop policy if exists fin_work_sessions_no_direct_write on public.fin_work_sessions;
-- Writes go through security-definer RPCs only (no direct insert/update for clients).

drop policy if exists fin_work_daily_reports_select on public.fin_work_daily_reports;
create policy fin_work_daily_reports_select on public.fin_work_daily_reports
  for select to authenticated
  using (public.fin_is_finance_manager());

grant select on public.fin_work_sessions to authenticated;
grant select on public.fin_work_daily_reports to authenticated;

grant execute on function public.fin_algiers_today() to authenticated;
grant execute on function public.fin_is_finance_manager(uuid) to authenticated;
grant execute on function public.fin_is_finance_team_user(uuid) to authenticated;
grant execute on function public.fin_work_close_stale(uuid) to authenticated;
grant execute on function public.fin_work_ping(text) to authenticated;
grant execute on function public.fin_work_end(text) to authenticated;
grant execute on function public.fin_work_build_daily_report(date) to service_role;

-- Managers can rebuild today's live report from the app
grant execute on function public.fin_work_build_daily_report(date) to authenticated;

commit;
