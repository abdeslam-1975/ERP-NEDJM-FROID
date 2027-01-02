-- La règle des demandes d'achat dépend de la date de l'opération (op_date).
-- Un achat daté de 2026 reste hors règle, même s'il est saisi en 2027.

begin;

create or replace function public.caisse_assert_purchase_request(p_operation_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text;
  v_buyer text;
  v_date date;
  v_voided timestamptz;
  v_request uuid;
  v_total numeric;
  v_threshold numeric;
  v_active timestamptz;
  r record;
begin
  select o.kind, o.buyer_name, o.op_date, o.voided_at, o.purchase_request_id
    into v_kind, v_buyer, v_date, v_voided, v_request
  from public.caisse_operations o
  where o.id = p_operation_id;
  if not found or v_kind <> 'ACHAT' or v_voided is not null then
    return;
  end if;
  select s.purchase_threshold, s.purchase_rule_active_from
    into v_threshold, v_active
  from public.caisse_settings s
  where s.id = 1;
  if v_active is null or v_date < (v_active at time zone 'Africa/Algiers')::date then
    return;
  end if;
  v_total := public.caisse_operation_total(p_operation_id);
  if v_total < coalesce(v_threshold, 5000) then
    return;
  end if;
  if v_request is null then
    raise exception 'Demande d''achat obligatoire : le total atteint le seuil de % DA.', trim(to_char(coalesce(v_threshold, 5000), 'FM999999990.00'))
      using errcode = 'P0001';
  end if;
  select * into r from public.caisse_purchase_requests where id = v_request;
  if not found then
    raise exception 'Demande d''achat introuvable.' using errcode = 'P0001';
  end if;
  if r.status = 'used' and r.used_operation_id = p_operation_id then
    null;
  elsif r.status <> 'approved' then
    raise exception 'La demande d''achat doit être acceptée par le super-admin.' using errcode = 'P0001';
  end if;
  if not r.notify_email_ok or not r.notify_telegram_ok then
    raise exception 'L''avis e-mail et Telegram de la demande d''achat n''est pas arrivé.' using errcode = 'P0001';
  end if;
  if r.buyer_name <> v_buyer then
    raise exception 'La demande d''achat ne correspond pas à l''acheteur.' using errcode = 'P0001';
  end if;
  if r.used_operation_id is not null and r.used_operation_id <> p_operation_id then
    raise exception 'Cette demande d''achat est déjà liée à un autre achat.' using errcode = 'P0001';
  end if;
  if v_total > r.estimated_total then
    raise exception 'Le montant de l''achat dépasse la demande d''achat. Modifiez la demande ou créez-en une nouvelle.'
      using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.caisse_assert_purchase_request(uuid) from public;
grant execute on function public.caisse_assert_purchase_request(uuid) to authenticated;

create or replace function public.caisse_release_purchase_request(p_operation_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request uuid;
  v_total numeric;
  v_threshold numeric;
  v_active timestamptz;
  v_date date;
  v_kind text;
begin
  if auth.uid() is null or not public.caisse_can_access() then
    raise exception 'Accès caisse refusé.' using errcode = 'P0001';
  end if;
  select o.purchase_request_id, o.op_date, o.kind
    into v_request, v_date, v_kind
  from public.caisse_operations o
  where o.id = p_operation_id
    and o.voided_at is null;
  if v_kind is distinct from 'ACHAT' or v_request is null then
    return;
  end if;
  select s.purchase_threshold, s.purchase_rule_active_from
    into v_threshold, v_active
  from public.caisse_settings s where s.id = 1;
  if v_active is null then
    return;
  end if;
  v_total := public.caisse_operation_total(p_operation_id);
  if v_date >= (v_active at time zone 'Africa/Algiers')::date and v_total >= coalesce(v_threshold, 5000) then
    return;
  end if;
  perform set_config('caisse.skip_guard', 'on', true);
  update public.caisse_operations
  set purchase_request_id = null
  where id = p_operation_id;
  update public.caisse_purchase_requests
  set status = 'approved', used_operation_id = null, updated_at = now()
  where id = v_request
    and used_operation_id = p_operation_id;
  perform set_config('caisse.skip_guard', 'off', true);
end;
$$;

revoke all on function public.caisse_release_purchase_request(uuid) from public;
grant execute on function public.caisse_release_purchase_request(uuid) to authenticated;

create or replace function public.caisse_sync_purchase_request_link()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_op uuid;
  v_request uuid;
  v_total numeric;
  v_threshold numeric;
  v_active timestamptz;
  v_date date;
  v_kind text;
  v_voided timestamptz;
begin
  if current_setting('caisse.skip_guard', true) = 'on' then
    return coalesce(new, old);
  end if;
  v_op := coalesce(new.operation_id, old.operation_id);
  select o.purchase_request_id, o.op_date, o.kind, o.voided_at
    into v_request, v_date, v_kind, v_voided
  from public.caisse_operations o
  where o.id = v_op;
  if v_kind is distinct from 'ACHAT' or v_voided is not null then
    return coalesce(new, old);
  end if;
  select s.purchase_threshold, s.purchase_rule_active_from
    into v_threshold, v_active
  from public.caisse_settings s where s.id = 1;
  if v_active is null or v_date < (v_active at time zone 'Africa/Algiers')::date then
    return coalesce(new, old);
  end if;
  v_total := public.caisse_operation_total(v_op);
  -- Ne pas libérer la demande pendant l'insertion ligne à ligne :
  -- le total peut rester sous le seuil jusqu'à la dernière ligne.
  if v_total >= coalesce(v_threshold, 5000) then
    perform public.caisse_assert_purchase_request(v_op);
    update public.caisse_purchase_requests
    set status = 'used', used_operation_id = v_op, updated_at = now()
    where id = v_request
      and status = 'approved'
      and (used_operation_id is null or used_operation_id = v_op);
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_caisse_lines_purchase_request on public.caisse_lines;
create trigger trg_caisse_lines_purchase_request
  after insert or update or delete on public.caisse_lines
  for each row execute function public.caisse_sync_purchase_request_link();


-- Changement de date : un achat déplacé après le démarrage doit avoir sa demande,
-- un achat ramené avant le démarrage la libère.
create or replace function public.caisse_purchase_request_on_date()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_threshold numeric;
  v_active timestamptz;
  v_start date;
begin
  if current_setting('caisse.skip_guard', true) = 'on' then
    return new;
  end if;
  if new.kind <> 'ACHAT' or new.voided_at is not null then
    return new;
  end if;
  select s.purchase_threshold, s.purchase_rule_active_from
    into v_threshold, v_active
  from public.caisse_settings s where s.id = 1;
  if v_active is null then
    return new;
  end if;
  v_start := (v_active at time zone 'Africa/Algiers')::date;
  if old.op_date < v_start and new.op_date >= v_start then
    if public.caisse_operation_total(new.id) >= coalesce(v_threshold, 5000) then
      perform public.caisse_assert_purchase_request(new.id);
      update public.caisse_purchase_requests
      set status = 'used', used_operation_id = new.id, updated_at = now()
      where id = new.purchase_request_id
        and status = 'approved'
        and (used_operation_id is null or used_operation_id = new.id);
    end if;
  elsif old.op_date >= v_start and new.op_date < v_start then
    update public.caisse_purchase_requests
    set status = 'approved', used_operation_id = null, updated_at = now()
    where used_operation_id = new.id;
    if new.purchase_request_id is not null then
      perform set_config('caisse.skip_guard', 'on', true);
      update public.caisse_operations set purchase_request_id = null where id = new.id;
      perform set_config('caisse.skip_guard', 'off', true);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_caisse_operations_purchase_request_date on public.caisse_operations;
create trigger trg_caisse_operations_purchase_request_date
  after update of op_date on public.caisse_operations
  for each row
  when (old.op_date is distinct from new.op_date)
  execute function public.caisse_purchase_request_on_date();

commit;
