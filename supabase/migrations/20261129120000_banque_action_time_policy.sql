-- Per-user Banque ACTION time windows (edit / delete).
-- Admin (SUPER_ADMIN / ADMIN_FINANCE) is never limited.
-- Non-admin: if an active USER policy exists, edit/delete only while
-- now() <= line.created_at + window; otherwise RBAC alone applies.

begin;

create table if not exists public.fin_bank_action_policies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.sys_users(id) on delete cascade,
  can_edit boolean not null default true,
  can_delete boolean not null default true,
  window_value integer not null check (window_value > 0 and window_value <= 100000),
  window_unit text not null check (window_unit in ('hour', 'day', 'week', 'month', 'year')),
  active boolean not null default true,
  created_by uuid references public.sys_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_bank_action_policies_user_uniq unique (user_id)
);

create index if not exists fin_bank_action_policies_active_idx
  on public.fin_bank_action_policies (user_id)
  where active;

alter table public.fin_bank_action_policies enable row level security;

drop policy if exists fin_bank_action_policies_read on public.fin_bank_action_policies;
create policy fin_bank_action_policies_read on public.fin_bank_action_policies
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.erp_has_perm('finance', 'update', null)
  );

drop policy if exists fin_bank_action_policies_write on public.fin_bank_action_policies;
create policy fin_bank_action_policies_write on public.fin_bank_action_policies
  for all to authenticated
  using (public.erp_has_perm('finance', 'update', null))
  with check (public.erp_has_perm('finance', 'update', null));

grant select, insert, update, delete on public.fin_bank_action_policies to authenticated;

create or replace function public.fin_bank_action_window_interval(
  p_value integer,
  p_unit text
)
returns interval
language sql
immutable
as $$
  select case lower(coalesce(p_unit, ''))
    when 'hour' then make_interval(hours => p_value)
    when 'day' then make_interval(days => p_value)
    when 'week' then make_interval(weeks => p_value)
    when 'month' then make_interval(months => p_value)
    when 'year' then make_interval(years => p_value)
    else null
  end;
$$;

create or replace function public.fin_bank_is_action_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    public.erp_is_super_admin()
    or exists (
      select 1
      from public.sys_user_site_roles usr
      join public.sys_roles r on r.id = usr.role_id
      where usr.user_id = auth.uid()
        and r.is_active
        and r.code in ('SUPER_ADMIN', 'ADMIN_FINANCE')
    ),
    false
  );
$$;

create or replace function public.fin_bank_action_allowed(
  p_action text,
  p_created_at timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_pol public.fin_bank_action_policies%rowtype;
  v_interval interval;
  v_action text := lower(trim(coalesce(p_action, '')));
begin
  if auth.uid() is null then return false; end if;
  if v_action not in ('update', 'delete') then return false; end if;
  if public.fin_bank_is_action_admin() then return true; end if;

  select * into v_pol
  from public.fin_bank_action_policies
  where user_id = auth.uid() and active
  limit 1;

  if not found then
    -- No personal window → keep classic RBAC.
    return public.fin_can_access(v_action::public.rbac_action, null);
  end if;

  if v_action = 'update' and not v_pol.can_edit then return false; end if;
  if v_action = 'delete' and not v_pol.can_delete then return false; end if;
  if not public.fin_can_access(v_action::public.rbac_action, null) then return false; end if;

  v_interval := public.fin_bank_action_window_interval(v_pol.window_value, v_pol.window_unit);
  if v_interval is null then return false; end if;
  if p_created_at is null then return false; end if;

  return now() <= (p_created_at + v_interval);
end;
$$;

grant execute on function public.fin_bank_action_window_interval(integer, text) to authenticated;
grant execute on function public.fin_bank_is_action_admin() to authenticated;
grant execute on function public.fin_bank_action_allowed(text, timestamptz) to authenticated;

-- Upsert policy RPC (admin only).
create or replace function public.fin_bank_upsert_action_policy(
  p_user_id uuid,
  p_can_edit boolean,
  p_can_delete boolean,
  p_window_value integer,
  p_window_unit text,
  p_active boolean default true
)
returns public.fin_bank_action_policies
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.fin_bank_action_policies%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.fin_bank_is_action_admin() then
    raise exception 'Réservé à l''administrateur Banque';
  end if;
  if p_user_id is null then raise exception 'Utilisateur requis'; end if;
  if p_window_value is null or p_window_value < 1 then
    raise exception 'Durée invalide';
  end if;
  if lower(coalesce(p_window_unit, '')) not in ('hour', 'day', 'week', 'month', 'year') then
    raise exception 'Unité invalide (hour/day/week/month/year)';
  end if;
  if not exists (select 1 from public.sys_users u where u.id = p_user_id) then
    raise exception 'Utilisateur introuvable';
  end if;

  insert into public.fin_bank_action_policies as p (
    user_id, can_edit, can_delete, window_value, window_unit, active, created_by, updated_at
  ) values (
    p_user_id,
    coalesce(p_can_edit, true),
    coalesce(p_can_delete, true),
    p_window_value,
    lower(p_window_unit),
    coalesce(p_active, true),
    auth.uid(),
    now()
  )
  on conflict (user_id) do update set
    can_edit = excluded.can_edit,
    can_delete = excluded.can_delete,
    window_value = excluded.window_value,
    window_unit = excluded.window_unit,
    active = excluded.active,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.fin_bank_upsert_action_policy(uuid, boolean, boolean, integer, text, boolean)
  to authenticated;

-- Patch save_line: enforce window on edit.
create or replace function public.fin_bank_save_line(
  p_account_id uuid,
  p_line_id uuid,
  p_op_date date,
  p_affectation text,
  p_libelle text,
  p_debit numeric,
  p_credit numeric,
  p_frais numeric,
  p_bc_label text default '',
  p_bc_url text default null,
  p_mode_label text default '',
  p_mode_url text default null,
  p_fac_label text default '',
  p_fac_url text default null,
  p_line_kind text default 'MANUAL',
  p_value_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account public.fin_accounts%rowtype;
  v_line public.fin_bank_lines%rowtype;
  v_id uuid;
  v_outflow numeric;
  v_available numeric;
  v_posted record;
  v_is_edit boolean := p_line_id is not null;
  v_skip_balance boolean := coalesce(current_setting('app.fin_archive_import', true), '') = '1';
  v_skip_renumber boolean := coalesce(current_setting('app.fin_archive_import', true), '') = '1';
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_account from public.fin_accounts where id = p_account_id for update;
  if not found or not v_account.active or v_account.account_type <> 'BANK' then
    raise exception 'Active bank account required';
  end if;
  if v_is_edit then
    if not public.fin_can_access('update', v_account.site_id) then raise exception 'Permission denied'; end if;
  else
    if not public.fin_can_access('create', v_account.site_id) then raise exception 'Permission denied'; end if;
  end if;
  if p_op_date is null then raise exception 'Date required'; end if;
  if public.fin_period_is_locked(p_account_id, p_op_date) then
    raise exception 'Financial period is locked';
  end if;
  if coalesce(p_line_kind, 'MANUAL') not in ('MANUAL', 'CAUTION', 'VIREMENT', 'IMPORT') then
    raise exception 'Invalid line kind';
  end if;

  p_debit := public.fin_bank_round(p_debit);
  p_credit := public.fin_bank_round(p_credit);
  p_frais := public.fin_bank_round(p_frais);
  if p_debit < 0 or p_credit < 0 or p_frais < 0 then raise exception 'Amounts must be positive'; end if;
  if p_debit = 0 and p_credit = 0 and p_frais = 0 then raise exception 'Empty operation'; end if;
  if p_debit > 0 and p_credit > 0 then raise exception 'Debit and credit cannot both be set'; end if;
  if nullif(trim(p_libelle), '') is null then raise exception 'Libellé required'; end if;

  if v_is_edit then
    select * into v_line from public.fin_bank_lines
    where id = p_line_id and account_id = p_account_id and deleted_at is null
    for update;
    if not found then raise exception 'Operation not found'; end if;
    if v_line.reconciled then raise exception 'Impossible de modifier une opération déjà rapprochée.'; end if;
    if not public.fin_bank_action_allowed('update', v_line.created_at) then
      raise exception 'Délai d''action dépassé : modification non autorisée pour cette opération.';
    end if;
  end if;

  v_outflow := public.fin_bank_round(p_credit + p_frais);
  v_available := public.fin_bank_sheet_balance(p_account_id);
  if v_is_edit then
    v_available := public.fin_bank_round(
      v_available + public.fin_bank_round(v_line.credit + v_line.frais)
    );
  end if;
  if not v_skip_balance
     and not coalesce(v_account.allow_negative, false)
     and v_outflow > v_available + 0.001 then
    raise exception 'Solde insuffisant. Disponible : % DA',
      to_char(v_available, 'FM999999999990.00');
  end if;

  if v_is_edit then
    perform public.fin_bank_reverse_linked_txs(v_line);
    v_id := v_line.id;
    update public.fin_bank_lines set
      op_date = p_op_date,
      value_date = coalesce(p_value_date, p_op_date),
      affectation = coalesce(trim(p_affectation), ''),
      bc_label = coalesce(trim(p_bc_label), ''),
      bc_url = nullif(trim(p_bc_url), ''),
      mode_label = coalesce(trim(p_mode_label), ''),
      mode_url = nullif(trim(p_mode_url), ''),
      fac_label = coalesce(trim(p_fac_label), ''),
      fac_url = nullif(trim(p_fac_url), ''),
      libelle = trim(p_libelle),
      debit = p_debit,
      credit = p_credit,
      frais = p_frais,
      line_kind = coalesce(p_line_kind, v_line.line_kind),
      debit_tx_id = null,
      credit_tx_id = null,
      frais_tx_id = null,
      updated_at = now()
    where id = v_id;
    perform public.fin_bank_log('MODIFICATION', v_account.name, 'Op ' || v_id::text || ' | ' || trim(p_libelle));
  else
    v_id := gen_random_uuid();
    insert into public.fin_bank_lines (
      id, account_id, op_date, value_date, affectation, bc_label, bc_url,
      mode_label, mode_url, fac_label, fac_url, libelle, debit, credit, frais,
      line_kind, created_by
    ) values (
      v_id, p_account_id, p_op_date, coalesce(p_value_date, p_op_date),
      coalesce(trim(p_affectation), ''), coalesce(trim(p_bc_label), ''), nullif(trim(p_bc_url), ''),
      coalesce(trim(p_mode_label), ''), nullif(trim(p_mode_url), ''),
      coalesce(trim(p_fac_label), ''), nullif(trim(p_fac_url), ''),
      trim(p_libelle), p_debit, p_credit, p_frais, coalesce(p_line_kind, 'MANUAL'), auth.uid()
    );
    perform public.fin_bank_log('AJOUT', v_account.name, 'Libellé: ' || trim(p_libelle));
  end if;

  select * into v_posted from public.fin_bank_post_linked_txs(
    v_id, v_account, p_op_date, trim(p_libelle), coalesce(trim(p_affectation), ''),
    coalesce(trim(p_mode_label), ''), p_debit, p_credit, p_frais
  );

  update public.fin_bank_lines set
    debit_tx_id = v_posted.debit_tx_id,
    credit_tx_id = v_posted.credit_tx_id,
    frais_tx_id = v_posted.frais_tx_id,
    updated_at = now()
  where id = v_id;

  if not v_skip_renumber then
    perform public.fin_bank_renumber(p_account_id);
  end if;

  return jsonb_build_object(
    'id', v_id,
    'balance', public.fin_bank_sheet_balance(p_account_id)
  );
end;
$$;

create or replace function public.fin_bank_delete_line(
  p_line_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.fin_bank_lines%rowtype;
  v_account public.fin_accounts%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_line from public.fin_bank_lines where id = p_line_id and deleted_at is null for update;
  if not found then raise exception 'Operation not found'; end if;
  select * into v_account from public.fin_accounts where id = v_line.account_id;
  if not public.fin_can_access('delete', v_account.site_id) then raise exception 'Permission denied'; end if;
  if v_line.reconciled then raise exception 'Impossible de supprimer une opération déjà rapprochée.'; end if;
  if not public.fin_bank_action_allowed('delete', v_line.created_at) then
    raise exception 'Délai d''action dépassé : suppression non autorisée pour cette opération.';
  end if;

  perform public.fin_bank_reverse_linked_txs(v_line);
  update public.fin_bank_lines set
    deleted_at = now(),
    debit_tx_id = null,
    credit_tx_id = null,
    frais_tx_id = null,
    updated_at = now()
  where id = p_line_id;

  perform public.fin_bank_renumber(v_line.account_id);
  perform public.fin_bank_log(
    'SUPPRESSION', v_account.name,
    'Op ' || coalesce(v_line.display_no::text, p_line_id::text) || ' | ' || v_line.libelle
  );

  return jsonb_build_object(
    'id', p_line_id,
    'balance', public.fin_bank_sheet_balance(v_line.account_id)
  );
end;
$$;

commit;
