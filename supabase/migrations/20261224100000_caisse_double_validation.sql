-- Double validation des opérations caisse :
-- 1) GERANT pour toutes les opérations des acheteurs
-- 2) SUPER_ADMIN ensuite
-- Les opérations déjà enregistrées avant cette migration restent validées.

begin;

alter table public.caisse_operations
  add column if not exists gerant_validated_at timestamptz,
  add column if not exists gerant_validated_by uuid references public.sys_users(id),
  add column if not exists admin_validated_at timestamptz,
  add column if not exists admin_validated_by uuid references public.sys_users(id);

-- skip_guard : le trigger refuse les UPDATE hors session applicative.
select set_config('caisse.skip_guard', 'on', true);
update public.caisse_operations
set
  gerant_validated_at = coalesce(gerant_validated_at, created_at, now()),
  admin_validated_at = coalesce(admin_validated_at, created_at, now())
where gerant_validated_at is null
   or admin_validated_at is null;
select set_config('caisse.skip_guard', 'off', true);

create or replace function public.caisse_is_gerant()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.sys_user_site_roles ur
    join public.sys_roles ro on ro.id = ur.role_id
    where ur.user_id = auth.uid()
      and ro.code = 'GERANT'
  );
$$;

create or replace function public.caisse_is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.erp_is_super_admin(auth.uid());
$$;

revoke all on function public.caisse_is_gerant() from public;
grant execute on function public.caisse_is_gerant() to authenticated;
revoke all on function public.caisse_is_super_admin() from public;
grant execute on function public.caisse_is_super_admin() to authenticated;

create or replace function public.caisse_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  f record;
  v_is_gerant boolean := false;
  v_is_super boolean := false;
begin
  if auth.uid() is null or not public.caisse_can_access() then
    return null;
  end if;
  select * into f from public.caisse_flags() limit 1;
  if not found then
    return null;
  end if;
  v_is_gerant := public.caisse_is_gerant();
  v_is_super := public.caisse_is_super_admin();
  return jsonb_build_object(
    'isAdmin', f.is_admin,
    'isSuperAdmin', coalesce(v_is_super, false),
    'isGerant', coalesce(v_is_gerant, false),
    'isMaster', f.buy_for_others or f.is_admin,
    'isUnlimited', f.dates_libres or f.is_admin,
    'canSeeAllJournal', f.see_all or f.is_admin,
    'canSeeCaisse', f.caisse_ops or f.is_admin,
    'canManage', f.can_edit or f.is_admin,
    'userName', f.actor_name,
    'solde', public.caisse_system_solde(),
    'today', to_char((timezone('Africa/Algiers', now()))::date, 'YYYY-MM-DD')
  );
end;
$$;

create or replace function public.caisse_guard_operation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  f record;
  v_today date := (timezone('Africa/Algiers', now()))::date;
  v_closed boolean;
  v_business_changed boolean;
begin
  if current_setting('caisse.skip_guard', true) = 'on' then
    return new;
  end if;

  select * into f from public.caisse_flags() limit 1;
  if not found then
    raise exception 'Session requise' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    -- Les tampons de validation ne passent que par les RPC dédiées.
    new.gerant_validated_at := old.gerant_validated_at;
    new.gerant_validated_by := old.gerant_validated_by;
    new.admin_validated_at := old.admin_validated_at;
    new.admin_validated_by := old.admin_validated_by;

    v_business_changed :=
      new.kind is distinct from old.kind
      or new.op_date is distinct from old.op_date
      or new.affectation is distinct from old.affectation
      or new.matricule is distinct from old.matricule
      or new.buyer_name is distinct from old.buyer_name
      or new.method is distinct from old.method
      or new.reference is distinct from old.reference
      or new.voided_at is distinct from old.voided_at
      or new.op_number is distinct from old.op_number;

    -- Après validation gérant : hors super-admin, seuls les champs bon restent modifiables.
    if old.gerant_validated_at is not null
       and not public.caisse_is_super_admin()
       and v_business_changed then
      raise exception 'Opération déjà validée par le gérant. Seul le super-admin peut la modifier ou la supprimer.'
        using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.voided_at is not null and old.voided_at is null then
    if not (f.is_admin or f.can_edit) then
      raise exception 'Accès réservé : droit Modifier/Supprimer requis.' using errcode = 'P0001';
    end if;
    new.voided_by := auth.uid();
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.kind = 'ACHAT' then
      if not (
        f.is_admin
        or new.buyer_name = f.actor_name
        or (f.buy_for_others and char_length(trim(new.buyer_name)) > 0)
      ) then
        raise exception 'Achat non autorisé pour cet acheteur' using errcode = 'P0001';
      end if;
      if not (f.is_admin or f.dates_libres) and new.op_date not in (v_today, v_today - 1) then
        raise exception 'Date limitée à hier et aujourd’hui' using errcode = 'P0001';
      end if;
    elsif not (f.is_admin or f.caisse_ops) then
      raise exception 'Accès caisse requis' using errcode = 'P0001';
    end if;
    if new.created_by is null then
      new.created_by := auth.uid();
    end if;
    new.gerant_validated_at := null;
    new.gerant_validated_by := null;
    new.admin_validated_at := null;
    new.admin_validated_by := null;
  elsif not (f.is_admin or f.can_edit) then
    raise exception 'Accès réservé : droit Modifier/Supprimer requis.' using errcode = 'P0001';
  end if;

  if new.kind in ('AVANCE', 'ALIMENTATION') and new.voided_at is null then
    select exists (
      select 1 from public.caisse_journal_closures c
      where c.op_date = new.op_date and c.status = 'CLOSED'
    ) into v_closed;
    if v_closed then
      raise exception 'Journée % clôturée. Demandez à l’admin de rouvrir la caisse pour cette date.', to_char(new.op_date, 'YYYY-MM-DD')
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.caisse_guard_lines()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_op uuid;
  v_gerant timestamptz;
begin
  if current_setting('caisse.skip_guard', true) = 'on' then
    return coalesce(new, old);
  end if;
  v_op := coalesce(new.operation_id, old.operation_id);
  select o.gerant_validated_at into v_gerant
  from public.caisse_operations o
  where o.id = v_op;
  if v_gerant is not null and not public.caisse_is_super_admin() then
    raise exception 'Opération déjà validée par le gérant. Seul le super-admin peut modifier les lignes.'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_caisse_lines_guard on public.caisse_lines;
create trigger trg_caisse_lines_guard
  before insert or update or delete on public.caisse_lines
  for each row execute function public.caisse_guard_lines();

create or replace function public.caisse_validate_gerant(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_op integer;
  v_ref text;
  v_aff text;
  v_pair text;
  r record;
begin
  if auth.uid() is null or not public.caisse_is_gerant() then
    raise exception 'Validation gérant réservée au gérant.' using errcode = 'P0001';
  end if;

  select o.op_number, o.reference, o.affectation
    into v_op, v_ref, v_aff
  from public.caisse_operations o
  where o.id = p_id
    and o.voided_at is null;
  if not found then
    raise exception 'Opération introuvable.' using errcode = 'P0001';
  end if;

  perform set_config('caisse.skip_guard', 'on', true);

  update public.caisse_operations
  set
    gerant_validated_at = coalesce(gerant_validated_at, now()),
    gerant_validated_by = coalesce(gerant_validated_by, auth.uid())
  where id = p_id
    and voided_at is null
    and admin_validated_at is null;

  if coalesce(v_aff, '') = 'TRANSFERT ACHETEUR' then
    v_pair := substring(coalesce(v_ref, '') from 'pair:([0-9a-f-]{36})');
    if v_pair is not null then
      for r in
        select o.id
        from public.caisse_operations o
        where o.voided_at is null
          and o.affectation = 'TRANSFERT ACHETEUR'
          and o.reference like '%pair:' || v_pair || '%'
          and o.id <> p_id
      loop
        update public.caisse_operations
        set
          gerant_validated_at = coalesce(gerant_validated_at, now()),
          gerant_validated_by = coalesce(gerant_validated_by, auth.uid())
        where id = r.id
          and voided_at is null
          and admin_validated_at is null;
      end loop;
    end if;
  end if;

  perform set_config('caisse.skip_guard', 'off', true);
  return coalesce(v_op, 0);
exception
  when others then
    perform set_config('caisse.skip_guard', 'off', true);
    raise;
end;
$$;

create or replace function public.caisse_validate_admin(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_op integer;
  v_ref text;
  v_aff text;
  v_pair text;
  v_gerant timestamptz;
  r record;
begin
  if auth.uid() is null or not public.caisse_is_super_admin() then
    raise exception 'Validation définitive réservée au super-admin.' using errcode = 'P0001';
  end if;

  select o.op_number, o.reference, o.affectation, o.gerant_validated_at
    into v_op, v_ref, v_aff, v_gerant
  from public.caisse_operations o
  where o.id = p_id
    and o.voided_at is null;
  if not found then
    raise exception 'Opération introuvable.' using errcode = 'P0001';
  end if;
  if v_gerant is null then
    raise exception 'Le gérant doit valider en premier.' using errcode = 'P0001';
  end if;

  perform set_config('caisse.skip_guard', 'on', true);

  update public.caisse_operations
  set
    admin_validated_at = coalesce(admin_validated_at, now()),
    admin_validated_by = coalesce(admin_validated_by, auth.uid())
  where id = p_id
    and voided_at is null
    and gerant_validated_at is not null;

  if coalesce(v_aff, '') = 'TRANSFERT ACHETEUR' then
    v_pair := substring(coalesce(v_ref, '') from 'pair:([0-9a-f-]{36})');
    if v_pair is not null then
      for r in
        select o.id
        from public.caisse_operations o
        where o.voided_at is null
          and o.affectation = 'TRANSFERT ACHETEUR'
          and o.reference like '%pair:' || v_pair || '%'
          and o.id <> p_id
      loop
        update public.caisse_operations
        set
          admin_validated_at = coalesce(admin_validated_at, now()),
          admin_validated_by = coalesce(admin_validated_by, auth.uid())
        where id = r.id
          and voided_at is null
          and gerant_validated_at is not null;
      end loop;
    end if;
  end if;

  perform set_config('caisse.skip_guard', 'off', true);
  return coalesce(v_op, 0);
exception
  when others then
    perform set_config('caisse.skip_guard', 'off', true);
    raise;
end;
$$;

create or replace function public.caisse_reopen_validation(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_op integer;
  v_ref text;
  v_aff text;
  v_pair text;
  r record;
begin
  if auth.uid() is null or not public.caisse_is_super_admin() then
    raise exception 'Réouverture de validation réservée au super-admin.' using errcode = 'P0001';
  end if;

  select o.op_number, o.reference, o.affectation
    into v_op, v_ref, v_aff
  from public.caisse_operations o
  where o.id = p_id
    and o.voided_at is null;
  if not found then
    raise exception 'Opération introuvable.' using errcode = 'P0001';
  end if;

  perform set_config('caisse.skip_guard', 'on', true);

  update public.caisse_operations
  set
    gerant_validated_at = null,
    gerant_validated_by = null,
    admin_validated_at = null,
    admin_validated_by = null
  where id = p_id
    and voided_at is null;

  if coalesce(v_aff, '') = 'TRANSFERT ACHETEUR' then
    v_pair := substring(coalesce(v_ref, '') from 'pair:([0-9a-f-]{36})');
    if v_pair is not null then
      for r in
        select o.id
        from public.caisse_operations o
        where o.voided_at is null
          and o.affectation = 'TRANSFERT ACHETEUR'
          and o.reference like '%pair:' || v_pair || '%'
          and o.id <> p_id
      loop
        update public.caisse_operations
        set
          gerant_validated_at = null,
          gerant_validated_by = null,
          admin_validated_at = null,
          admin_validated_by = null
        where id = r.id
          and voided_at is null;
      end loop;
    end if;
  end if;

  perform set_config('caisse.skip_guard', 'off', true);
  return coalesce(v_op, 0);
exception
  when others then
    perform set_config('caisse.skip_guard', 'off', true);
    raise;
end;
$$;

revoke all on function public.caisse_validate_gerant(uuid) from public;
grant execute on function public.caisse_validate_gerant(uuid) to authenticated;
revoke all on function public.caisse_validate_admin(uuid) from public;
grant execute on function public.caisse_validate_admin(uuid) to authenticated;
revoke all on function public.caisse_reopen_validation(uuid) from public;
grant execute on function public.caisse_reopen_validation(uuid) to authenticated;

create or replace function public.caisse_restore_operation(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_op integer;
  v_ref text;
  v_aff text;
  v_pair text;
  v_count integer;
  r record;
begin
  if auth.uid() is null or not public.caisse_can_restore_operations() then
    raise exception 'Accès réservé : restauration admin (ou droit délégué).' using errcode = 'P0001';
  end if;

  select o.op_number, o.reference, o.affectation
    into v_op, v_ref, v_aff
  from public.caisse_operations o
  where o.id = p_id
    and o.voided_at is not null;
  if not found then
    raise exception 'Opération supprimée introuvable.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(872314001);
  perform set_config('caisse.skip_guard', 'on', true);

  with all_ops as (
    select id, row_number() over (order by id) as rn
    from public.caisse_operations
  )
  update public.caisse_operations o
  set op_number = -1500000000 - all_ops.rn
  from all_ops
  where o.id = all_ops.id;

  update public.caisse_operations
  set
    voided_at = null,
    voided_by = null,
    gerant_validated_at = null,
    gerant_validated_by = null,
    admin_validated_at = null,
    admin_validated_by = null
  where id = p_id
    and voided_at is not null;

  get diagnostics v_count = row_count;
  if v_count < 1 then
    perform set_config('caisse.skip_guard', 'off', true);
    raise exception 'Restauration impossible (aucune ligne mise à jour).' using errcode = 'P0001';
  end if;

  if coalesce(v_aff, '') = 'TRANSFERT ACHETEUR' then
    v_pair := substring(coalesce(v_ref, '') from 'pair:([0-9a-f-]{36})');
    if v_pair is not null then
      for r in
        select o.id
        from public.caisse_operations o
        where o.voided_at is not null
          and o.affectation = 'TRANSFERT ACHETEUR'
          and o.reference like '%pair:' || v_pair || '%'
          and o.id <> p_id
      loop
        update public.caisse_operations
        set
          voided_at = null,
          voided_by = null,
          gerant_validated_at = null,
          gerant_validated_by = null,
          admin_validated_at = null,
          admin_validated_by = null
        where id = r.id
          and voided_at is not null;
      end loop;
    end if;
  end if;

  with numbered as (
    select
      id,
      row_number() over (order by voided_at nulls last, created_at, id) as rn
    from public.caisse_operations
    where voided_at is not null
  )
  update public.caisse_operations o
  set op_number = -numbered.rn
  from numbered
  where o.id = numbered.id;

  with ordered as (
    select
      id,
      row_number() over (order by op_date, created_at, id) as rn
    from public.caisse_operations
    where voided_at is null
  )
  update public.caisse_operations o
  set op_number = ordered.rn
  from ordered
  where o.id = ordered.id;

  select count(*)::integer into v_count
  from public.caisse_operations
  where voided_at is null;

  if v_count = 0 then
    perform setval('public.caisse_op_seq', 1, false);
  else
    perform setval('public.caisse_op_seq', v_count, true);
  end if;

  perform set_config('caisse.skip_guard', 'off', true);

  select o.op_number into v_op
  from public.caisse_operations o
  where o.id = p_id
    and o.voided_at is null;
  if not found then
    raise exception 'Restauration échouée : l’opération est toujours en corbeille.' using errcode = 'P0001';
  end if;

  return coalesce(v_op, 0);
exception
  when others then
    perform set_config('caisse.skip_guard', 'off', true);
    raise;
end;
$$;

revoke all on function public.caisse_restore_operation(uuid) from public;
grant execute on function public.caisse_restore_operation(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
