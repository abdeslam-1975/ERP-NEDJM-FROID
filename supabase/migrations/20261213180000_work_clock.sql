-- Active work chronometer: time each employee actually works in the ERP.
-- Seconds are credited only by the client while the user is interacting.
-- An open but idle application does not add time.

begin;

create table if not exists public.sys_work_clock_days (
  user_id uuid not null references public.sys_users (id) on delete cascade,
  work_date date not null,
  active_seconds integer not null default 0 check (active_seconds >= 0),
  first_active_at timestamptz,
  last_active_at timestamptz,
  updated_at timestamptz not null default now(),
  -- Unused credit, refilled by elapsed wall time, so several modules flushed
  -- together are all accepted while the day cannot grow faster than real time.
  credit_budget integer not null default 30,
  primary key (user_id, work_date)
);

create table if not exists public.sys_work_clock_modules (
  user_id uuid not null references public.sys_users (id) on delete cascade,
  work_date date not null,
  module text not null
    check (module in (
      'accueil', 'rh', 'finance', 'caisse', 'ventes', 'achats',
      'referentiels', 'decisions', 'parametres', 'administration', 'app'
    )),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  first_active_at timestamptz,
  last_active_at timestamptz,
  primary key (user_id, work_date, module)
);

create index if not exists sys_work_clock_days_day_idx
  on public.sys_work_clock_days (work_date desc);

alter table public.sys_work_clock_days enable row level security;
alter table public.sys_work_clock_modules enable row level security;

create or replace function public.sys_work_clock_today()
returns date
language sql
stable
set search_path = public, pg_temp
as $$
  select (timezone('Africa/Algiers', now()))::date;
$$;

create or replace function public.sys_work_clock_can_see_all(p_uid uuid default auth.uid())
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
          and r.code in ('GERANT', 'ADMIN_RH', 'ADMIN_FINANCE')
      );
$$;

-- Credit active seconds for the signed-in user. The amount cannot exceed
-- wall time since the previous credit, so an open idle tab cannot inflate it
-- beyond what the client already limited, and a client cannot add more time
-- than has actually passed.
create or replace function public.sys_work_clock_add(p_seconds integer, p_module text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.sys_work_clock_today();
  v_add integer;
  v_prev timestamptz;
  v_budget integer;
  v_elapsed integer;
  v_total integer;
  v_found boolean := false;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if not public.sys_user_is_active(v_uid) then
    raise exception 'Compte inactif';
  end if;
  if p_module is null or p_module not in (
    'accueil', 'rh', 'finance', 'caisse', 'ventes', 'achats',
    'referentiels', 'decisions', 'parametres', 'administration', 'app'
  ) then
    raise exception 'Module invalide';
  end if;

  v_add := greatest(0, coalesce(p_seconds, 0));
  if v_add = 0 then
    select active_seconds into v_total
    from public.sys_work_clock_days
    where user_id = v_uid and work_date = v_day;
    return coalesce(v_total, 0);
  end if;

  -- One call covers at most 15 minutes of recovered active time.
  v_add := least(v_add, 900);

  select updated_at, credit_budget, true
    into v_prev, v_budget, v_found
  from public.sys_work_clock_days
  where user_id = v_uid and work_date = v_day
  for update;

  if v_found then
    v_elapsed := greatest(0, floor(extract(epoch from (now() - v_prev)))::integer);
    v_budget := least(900, coalesce(v_budget, 0) + v_elapsed);
    v_add := least(v_add, v_budget);
  else
    v_budget := 30;
    v_add := least(v_add, v_budget);
  end if;

  if v_add <= 0 then
    if v_found then
      update public.sys_work_clock_days
      set credit_budget = v_budget, updated_at = now()
      where user_id = v_uid and work_date = v_day;
    end if;
    select active_seconds into v_total
    from public.sys_work_clock_days
    where user_id = v_uid and work_date = v_day;
    return coalesce(v_total, 0);
  end if;

  insert into public.sys_work_clock_days (
    user_id, work_date, active_seconds, first_active_at, last_active_at, updated_at, credit_budget
  )
  values (v_uid, v_day, v_add, now(), now(), now(), greatest(0, v_budget - v_add))
  on conflict (user_id, work_date) do update
  set
    active_seconds = public.sys_work_clock_days.active_seconds + excluded.active_seconds,
    first_active_at = coalesce(public.sys_work_clock_days.first_active_at, excluded.first_active_at),
    last_active_at = now(),
    updated_at = now(),
    credit_budget = greatest(0, v_budget - v_add);

  insert into public.sys_work_clock_modules (
    user_id, work_date, module, active_seconds, first_active_at, last_active_at
  )
  values (v_uid, v_day, p_module, v_add, now(), now())
  on conflict (user_id, work_date, module) do update
  set
    active_seconds = public.sys_work_clock_modules.active_seconds + excluded.active_seconds,
    first_active_at = coalesce(public.sys_work_clock_modules.first_active_at, excluded.first_active_at),
    last_active_at = now();

  select active_seconds into v_total
  from public.sys_work_clock_days
  where user_id = v_uid and work_date = v_day;

  return coalesce(v_total, 0);
end;
$$;

create or replace function public.sys_work_clock_mine()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.sys_work_clock_today();
  v_seconds integer := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select coalesce(active_seconds, 0) into v_seconds
  from public.sys_work_clock_days
  where user_id = v_uid and work_date = v_day;
  return jsonb_build_object(
    'work_date', v_day,
    'active_seconds', coalesce(v_seconds, 0)
  );
end;
$$;

create or replace function public.sys_work_clock_report(p_day date default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := coalesce(p_day, public.sys_work_clock_today());
  v_all boolean;
  v_today date := public.sys_work_clock_today();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  v_all := public.sys_work_clock_can_see_all(v_uid);

  return jsonb_build_object(
    'work_date', v_day,
    'timezone', 'Africa/Algiers',
    'generated_at', now(),
    'scope', case when v_all then 'all' else 'self' end,
    'users', coalesce((
      select jsonb_agg(row_to_json(q)::jsonb order by q.active_seconds desc, q.name)
      from (
        select
          u.id as user_id,
          coalesce(nullif(trim(u.full_name), ''), u.email) as name,
          u.email,
          coalesce(d.active_seconds, 0) as active_seconds,
          d.first_active_at,
          d.last_active_at,
          (
            v_day = v_today
            and d.last_active_at is not null
            and d.last_active_at > now() - interval '2 minutes'
          ) as working_now,
          coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'module', m.module,
                'seconds', m.active_seconds,
                'first_active_at', m.first_active_at,
                'last_active_at', m.last_active_at
              )
              order by m.active_seconds desc
            )
            from public.sys_work_clock_modules m
            where m.user_id = u.id and m.work_date = v_day
          ), '[]'::jsonb) as modules
        from public.sys_users u
        left join public.sys_work_clock_days d
          on d.user_id = u.id and d.work_date = v_day
        where u.status = 'ACTIVE'
          and (v_all or u.id = v_uid)
      ) q
    ), '[]'::jsonb)
  );
end;
$$;

drop policy if exists sys_work_clock_days_select on public.sys_work_clock_days;
create policy sys_work_clock_days_select on public.sys_work_clock_days
  for select to authenticated
  using (user_id = auth.uid() or public.sys_work_clock_can_see_all());

drop policy if exists sys_work_clock_modules_select on public.sys_work_clock_modules;
create policy sys_work_clock_modules_select on public.sys_work_clock_modules
  for select to authenticated
  using (user_id = auth.uid() or public.sys_work_clock_can_see_all());

grant select on public.sys_work_clock_days to authenticated;
grant select on public.sys_work_clock_modules to authenticated;

grant execute on function public.sys_work_clock_today() to authenticated;
grant execute on function public.sys_work_clock_can_see_all(uuid) to authenticated;
grant execute on function public.sys_work_clock_add(integer, text) to authenticated;
grant execute on function public.sys_work_clock_mine() to authenticated;
grant execute on function public.sys_work_clock_report(date) to authenticated;

commit;
