-- Demandes d'achat caisse.
-- Un achat dont le total atteint le seuil exige une demande acceptée,
-- notifiée par e-mail et Telegram, et liée à cette seule opération.
-- Les opérations créées avant l'activation restent hors règle.

begin;

alter table public.caisse_settings
  add column if not exists purchase_threshold numeric(18,2) not null default 5000,
  add column if not exists purchase_rule_active_from timestamptz;

update public.caisse_settings
set purchase_rule_active_from = coalesce(purchase_rule_active_from, now())
where id = 1;

alter table public.caisse_operations
  add column if not exists purchase_request_id uuid;

create sequence if not exists public.caisse_purchase_request_seq;

create table if not exists public.caisse_purchase_requests (
  id uuid primary key default gen_random_uuid(),
  request_number integer not null unique default nextval('public.caisse_purchase_request_seq'),
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'approved', 'rejected', 'used')),
  buyer_name text not null,
  affectation text not null,
  matricule text not null default '',
  reason text not null,
  estimated_total numeric(18,2) not null default 0,
  requested_by uuid not null references public.sys_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  notify_email_ok boolean not null default false,
  notify_telegram_ok boolean not null default false,
  notify_error text,
  approved_at timestamptz,
  approved_by uuid references public.sys_users(id),
  rejected_at timestamptz,
  rejected_by uuid references public.sys_users(id),
  reject_reason text,
  used_operation_id uuid references public.caisse_operations(id),
  constraint caisse_purchase_requests_buyer_len check (char_length(trim(buyer_name)) between 1 and 160),
  constraint caisse_purchase_requests_reason_len check (char_length(trim(reason)) between 3 and 500),
  constraint caisse_purchase_requests_total_pos check (estimated_total >= 0)
);

create table if not exists public.caisse_purchase_request_lines (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.caisse_purchase_requests(id) on delete cascade,
  line_no integer not null check (line_no >= 1),
  designation text not null,
  item_val text not null default '',
  unit text not null default 'U',
  qty numeric(18,4) not null check (qty > 0),
  unit_price numeric(18,2) not null check (unit_price >= 0),
  unique (request_id, line_no)
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'caisse_operations_purchase_request_fk'
  ) then
    alter table public.caisse_operations
      add constraint caisse_operations_purchase_request_fk
      foreign key (purchase_request_id) references public.caisse_purchase_requests(id);
  end if;
end $$;

create unique index if not exists caisse_purchase_requests_used_op_uq
  on public.caisse_purchase_requests (used_operation_id)
  where used_operation_id is not null;

create index if not exists caisse_purchase_requests_buyer_idx
  on public.caisse_purchase_requests (buyer_name, status);

alter table public.caisse_purchase_requests enable row level security;
alter table public.caisse_purchase_request_lines enable row level security;

create or replace function public.caisse_purchase_request_visible(p_buyer text, p_requested_by uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.caisse_can_access()
    and (
      p_requested_by = auth.uid()
      or p_buyer = (select f.actor_name from public.caisse_flags() f)
      or (select f.is_admin or f.see_all from public.caisse_flags() f)
      or public.caisse_is_gerant()
      or public.caisse_is_super_admin()
    );
$$;

revoke all on function public.caisse_purchase_request_visible(text, uuid) from public;
grant execute on function public.caisse_purchase_request_visible(text, uuid) to authenticated;

drop policy if exists caisse_purchase_requests_read on public.caisse_purchase_requests;
create policy caisse_purchase_requests_read on public.caisse_purchase_requests
  for select to authenticated
  using (public.caisse_purchase_request_visible(buyer_name, requested_by));

drop policy if exists caisse_purchase_request_lines_read on public.caisse_purchase_request_lines;
create policy caisse_purchase_request_lines_read on public.caisse_purchase_request_lines
  for select to authenticated
  using (
    exists (
      select 1 from public.caisse_purchase_requests r
      where r.id = request_id
        and public.caisse_purchase_request_visible(r.buyer_name, r.requested_by)
    )
  );

grant select on public.caisse_purchase_requests to authenticated;
grant select on public.caisse_purchase_request_lines to authenticated;
grant usage, select on sequence public.caisse_purchase_request_seq to authenticated;

create or replace function public.caisse_purchase_rule()
returns table (threshold numeric, active_from timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.purchase_threshold, s.purchase_rule_active_from
  from public.caisse_settings s
  where s.id = 1
    and public.caisse_can_access();
$$;

revoke all on function public.caisse_purchase_rule() from public;
grant execute on function public.caisse_purchase_rule() to authenticated;

create or replace function public.caisse_set_purchase_threshold(p_amount numeric)
returns numeric
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.caisse_is_super_admin() then
    raise exception 'Le seuil des demandes d''achat est réservé au super-admin.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount < 0 then
    raise exception 'Seuil invalide.' using errcode = 'P0001';
  end if;
  update public.caisse_settings
  set purchase_threshold = round(p_amount, 2)
  where id = 1;
  return (select purchase_threshold from public.caisse_settings where id = 1);
end;
$$;

revoke all on function public.caisse_set_purchase_threshold(numeric) from public;
grant execute on function public.caisse_set_purchase_threshold(numeric) to authenticated;

create or replace function public.caisse_save_purchase_request(
  p_id uuid,
  p_buyer text,
  p_affectation text,
  p_matricule text,
  p_reason text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  f record;
  v_id uuid;
  v_buyer text := trim(coalesce(p_buyer, ''));
  v_aff text := trim(coalesce(p_affectation, ''));
  v_reason text := trim(coalesce(p_reason, ''));
  v_total numeric(18,2) := 0;
  v_status text;
  v_line jsonb;
  v_no integer := 0;
  v_qty numeric;
  v_price numeric;
  v_desc text;
begin
  if auth.uid() is null or not public.caisse_can_access() then
    raise exception 'Accès caisse refusé.' using errcode = 'P0001';
  end if;
  select * into f from public.caisse_flags() limit 1;
  if not found then
    raise exception 'Session requise.' using errcode = 'P0001';
  end if;
  if v_buyer = '' then
    v_buyer := f.actor_name;
  end if;
  if v_buyer <> f.actor_name and not (f.is_admin or f.buy_for_others) then
    raise exception 'Demande non autorisée pour cet acheteur.' using errcode = 'P0001';
  end if;
  if v_aff = '' then
    raise exception 'Choisissez une affectation.' using errcode = 'P0001';
  end if;
  if v_aff = 'PARC ROULANT' and trim(coalesce(p_matricule, '')) = '' then
    raise exception 'Sélectionnez le matricule.' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'Indiquez le motif de la demande.' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 1 then
    raise exception 'Ajoutez au moins un article.' using errcode = 'P0001';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_desc := trim(coalesce(v_line->>'designation', ''));
    v_qty := coalesce((v_line->>'qty')::numeric, 0);
    v_price := coalesce((v_line->>'unitPrice')::numeric, -1);
    if v_desc = '' or v_qty <= 0 or v_price < 0 then
      raise exception 'Complétez désignation, quantité et prix.' using errcode = 'P0001';
    end if;
    v_total := v_total + round(v_qty * v_price, 2);
  end loop;

  if p_id is null then
    insert into public.caisse_purchase_requests (
      buyer_name, affectation, matricule, reason, estimated_total, requested_by, status
    ) values (
      v_buyer,
      v_aff,
      case when v_aff = 'PARC ROULANT' then trim(coalesce(p_matricule, '')) else '' end,
      v_reason,
      v_total,
      auth.uid(),
      'draft'
    )
    returning id into v_id;
  else
    select status into v_status
    from public.caisse_purchase_requests
    where id = p_id
    for update;
    if v_status is null then
      raise exception 'Demande introuvable.' using errcode = 'P0001';
    end if;
    if v_status = 'used' and not public.caisse_is_super_admin() then
      raise exception 'Demande déjà utilisée par un achat. Seul le super-admin peut la modifier.' using errcode = 'P0001';
    end if;
    if not (
      public.caisse_is_super_admin()
      or exists (
        select 1 from public.caisse_purchase_requests r
        where r.id = p_id
          and (r.requested_by = auth.uid() or r.buyer_name = f.actor_name or f.is_admin or f.buy_for_others)
      )
    ) then
      raise exception 'Modification de cette demande refusée.' using errcode = 'P0001';
    end if;
    -- Toute modification remet la demande en brouillon : nouvel envoi, puis nouvel accord.
    update public.caisse_purchase_requests
    set
      buyer_name = v_buyer,
      affectation = v_aff,
      matricule = case when v_aff = 'PARC ROULANT' then trim(coalesce(p_matricule, '')) else '' end,
      reason = v_reason,
      estimated_total = v_total,
      status = 'draft',
      sent_at = null,
      notify_email_ok = false,
      notify_telegram_ok = false,
      notify_error = null,
      approved_at = null,
      approved_by = null,
      rejected_at = null,
      rejected_by = null,
      reject_reason = null,
      updated_at = now()
    where id = p_id;
    v_id := p_id;
    delete from public.caisse_purchase_request_lines where request_id = v_id;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_no := v_no + 1;
    insert into public.caisse_purchase_request_lines (
      request_id, line_no, designation, item_val, unit, qty, unit_price
    ) values (
      v_id,
      v_no,
      trim(v_line->>'designation'),
      trim(coalesce(v_line->>'itemVal', '')),
      coalesce(nullif(trim(v_line->>'unit'), ''), 'U'),
      (v_line->>'qty')::numeric,
      (v_line->>'unitPrice')::numeric
    );
  end loop;

  return v_id;
end;
$$;

revoke all on function public.caisse_save_purchase_request(uuid, text, text, text, text, jsonb) from public;
grant execute on function public.caisse_save_purchase_request(uuid, text, text, text, text, jsonb) to authenticated;

create or replace function public.caisse_submit_purchase_request(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  f record;
  v_number integer;
  v_status text;
  v_buyer text;
  v_requested uuid;
begin
  if auth.uid() is null or not public.caisse_can_access() then
    raise exception 'Accès caisse refusé.' using errcode = 'P0001';
  end if;
  select * into f from public.caisse_flags() limit 1;
  select request_number, status, buyer_name, requested_by
    into v_number, v_status, v_buyer, v_requested
  from public.caisse_purchase_requests
  where id = p_id
  for update;
  if v_number is null then
    raise exception 'Demande introuvable.' using errcode = 'P0001';
  end if;
  if v_status not in ('draft', 'rejected', 'sent') then
    raise exception 'Modifiez la demande avant de la renvoyer.' using errcode = 'P0001';
  end if;
  if not (
    v_requested = auth.uid()
    or v_buyer = f.actor_name
    or f.is_admin
    or f.buy_for_others
    or public.caisse_is_super_admin()
  ) then
    raise exception 'Envoi de cette demande refusé.' using errcode = 'P0001';
  end if;
  update public.caisse_purchase_requests
  set
    status = 'sent',
    sent_at = now(),
    notify_email_ok = false,
    notify_telegram_ok = false,
    notify_error = null,
    approved_at = null,
    approved_by = null,
    rejected_at = null,
    rejected_by = null,
    reject_reason = null,
    updated_at = now()
  where id = p_id;
  return v_number;
end;
$$;

revoke all on function public.caisse_submit_purchase_request(uuid) from public;
grant execute on function public.caisse_submit_purchase_request(uuid) to authenticated;

create or replace function public.caisse_mark_purchase_request_notify(
  p_id uuid,
  p_email_ok boolean,
  p_telegram_ok boolean,
  p_error text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  if auth.uid() is null or not public.caisse_can_access() then
    raise exception 'Accès caisse refusé.' using errcode = 'P0001';
  end if;
  select status into v_status from public.caisse_purchase_requests where id = p_id;
  if v_status is distinct from 'sent' then
    raise exception 'La demande doit être envoyée avant l''avis.' using errcode = 'P0001';
  end if;
  update public.caisse_purchase_requests
  set
    notify_email_ok = coalesce(p_email_ok, false),
    notify_telegram_ok = coalesce(p_telegram_ok, false),
    notify_error = nullif(trim(coalesce(p_error, '')), ''),
    updated_at = now()
  where id = p_id;
end;
$$;

revoke all on function public.caisse_mark_purchase_request_notify(uuid, boolean, boolean, text) from public;
grant execute on function public.caisse_mark_purchase_request_notify(uuid, boolean, boolean, text) to authenticated;

create or replace function public.caisse_decide_purchase_request(
  p_id uuid,
  p_approve boolean,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_number integer;
  v_status text;
  v_email boolean;
  v_telegram boolean;
begin
  if auth.uid() is null or not public.caisse_is_super_admin() then
    raise exception 'La décision sur une demande d''achat est réservée au super-admin.' using errcode = 'P0001';
  end if;
  select request_number, status, notify_email_ok, notify_telegram_ok
    into v_number, v_status, v_email, v_telegram
  from public.caisse_purchase_requests
  where id = p_id
  for update;
  if v_number is null then
    raise exception 'Demande introuvable.' using errcode = 'P0001';
  end if;
  if v_status <> 'sent' then
    raise exception 'Seule une demande envoyée peut être acceptée ou refusée.' using errcode = 'P0001';
  end if;
  if p_approve then
    if not v_email or not v_telegram then
      raise exception 'L''avis e-mail et Telegram doit être arrivé avant l''acceptation.' using errcode = 'P0001';
    end if;
    update public.caisse_purchase_requests
    set status = 'approved', approved_at = now(), approved_by = auth.uid(), updated_at = now()
    where id = p_id;
  else
    if char_length(trim(coalesce(p_reason, ''))) < 3 then
      raise exception 'Indiquez le motif du refus.' using errcode = 'P0001';
    end if;
    update public.caisse_purchase_requests
    set
      status = 'rejected',
      rejected_at = now(),
      rejected_by = auth.uid(),
      reject_reason = trim(p_reason),
      updated_at = now()
    where id = p_id;
  end if;
  return v_number;
end;
$$;

revoke all on function public.caisse_decide_purchase_request(uuid, boolean, text) from public;
grant execute on function public.caisse_decide_purchase_request(uuid, boolean, text) to authenticated;

create or replace function public.caisse_operation_total(p_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(l.qty * l.unit_price), 0)
  from public.caisse_lines l
  where l.operation_id = p_id;
$$;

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
  v_created timestamptz;
  v_voided timestamptz;
  v_request uuid;
  v_total numeric;
  v_threshold numeric;
  v_active timestamptz;
  r record;
begin
  select o.kind, o.buyer_name, o.created_at, o.voided_at, o.purchase_request_id
    into v_kind, v_buyer, v_created, v_voided, v_request
  from public.caisse_operations o
  where o.id = p_operation_id;
  if not found or v_kind <> 'ACHAT' or v_voided is not null then
    return;
  end if;
  select s.purchase_threshold, s.purchase_rule_active_from
    into v_threshold, v_active
  from public.caisse_settings s
  where s.id = 1;
  if v_active is null or v_created < v_active then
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
  v_created timestamptz;
  v_kind text;
begin
  if auth.uid() is null or not public.caisse_can_access() then
    raise exception 'Accès caisse refusé.' using errcode = 'P0001';
  end if;
  select o.purchase_request_id, o.created_at, o.kind
    into v_request, v_created, v_kind
  from public.caisse_operations o
  where o.id = p_operation_id
    and o.voided_at is null;
  if v_kind is distinct from 'ACHAT' or v_request is null then
    return;
  end if;
  select s.purchase_threshold, s.purchase_rule_active_from
    into v_threshold, v_active
  from public.caisse_settings s where s.id = 1;
  if v_active is null or v_created < v_active then
    return;
  end if;
  v_total := public.caisse_operation_total(p_operation_id);
  if v_total >= coalesce(v_threshold, 5000) then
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
  v_created timestamptz;
  v_kind text;
  v_voided timestamptz;
begin
  if current_setting('caisse.skip_guard', true) = 'on' then
    return coalesce(new, old);
  end if;
  v_op := coalesce(new.operation_id, old.operation_id);
  select o.purchase_request_id, o.created_at, o.kind, o.voided_at
    into v_request, v_created, v_kind, v_voided
  from public.caisse_operations o
  where o.id = v_op;
  if v_kind is distinct from 'ACHAT' or v_voided is not null then
    return coalesce(new, old);
  end if;
  select s.purchase_threshold, s.purchase_rule_active_from
    into v_threshold, v_active
  from public.caisse_settings s where s.id = 1;
  if v_active is null or v_created < v_active then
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

create or replace function public.caisse_purchase_request_on_void()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.voided_at is not null and old.voided_at is null and old.purchase_request_id is not null then
    update public.caisse_purchase_requests
    set status = 'approved', used_operation_id = null, updated_at = now()
    where id = old.purchase_request_id
      and used_operation_id = old.id;
  elsif new.voided_at is null and old.voided_at is not null and new.purchase_request_id is not null then
    if exists (
      select 1 from public.caisse_purchase_requests r
      where r.id = new.purchase_request_id
        and r.used_operation_id is not null
        and r.used_operation_id <> new.id
    ) then
      raise exception 'La demande d''achat de cette opération est déjà liée à un autre achat.' using errcode = 'P0001';
    end if;
    update public.caisse_purchase_requests
    set status = 'used', used_operation_id = new.id, updated_at = now()
    where id = new.purchase_request_id;
    perform public.caisse_assert_purchase_request(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_caisse_operations_purchase_request on public.caisse_operations;
create trigger trg_caisse_operations_purchase_request
  after update of voided_at on public.caisse_operations
  for each row execute function public.caisse_purchase_request_on_void();

-- Validation : même contrôle que l'enregistrement.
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

  perform public.caisse_assert_purchase_request(p_id);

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
        perform public.caisse_assert_purchase_request(r.id);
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

  perform public.caisse_assert_purchase_request(p_id);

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
        perform public.caisse_assert_purchase_request(r.id);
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

commit;

notify pgrst, 'reload schema';
