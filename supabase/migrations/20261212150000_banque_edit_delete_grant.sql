-- Honor the Banque user delete grant, and measure the ACTION window from
-- the moment a line was recorded. Archive rows store created_at as an
-- ordering stamp, which made the window expire for imported operations.

begin;

alter table public.fin_bank_lines
  add column if not exists recorded_at timestamptz;

update public.fin_bank_lines
set recorded_at = created_at
where recorded_at is null;

update public.fin_bank_lines l
set recorded_at = src.imported_at
from (
  select account_id, min(updated_at) as imported_at
  from public.fin_bank_lines
  where created_at::date < op_date
  group by account_id
) src
where l.account_id = src.account_id
  and l.created_at::date < l.op_date
  and src.imported_at is not null;

alter table public.fin_bank_lines
  alter column recorded_at set default now();

update public.fin_bank_lines
set recorded_at = coalesce(recorded_at, created_at, now())
where recorded_at is null;

alter table public.fin_bank_lines
  alter column recorded_at set not null;

create or replace function public.fin_bank_can_delete()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_pol public.fin_bank_action_policies%rowtype;
begin
  if auth.uid() is null then return false; end if;
  if public.fin_can_access('delete', null) then return true; end if;

  select * into v_pol
  from public.fin_bank_action_policies
  where user_id = auth.uid() and active
  limit 1;

  if not found or not v_pol.can_delete then
    return false;
  end if;

  return public.fin_can_access('update', null)
    or public.fin_can_access('create', null)
    or public.fin_can_access('read', null);
end;
$$;

grant execute on function public.fin_bank_can_delete() to authenticated;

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
    if v_action = 'delete' then
      return public.fin_bank_can_delete();
    end if;
    return public.fin_can_access(v_action::public.rbac_action, null);
  end if;

  if v_action = 'update' and not v_pol.can_edit then return false; end if;
  if v_action = 'delete' and not v_pol.can_delete then return false; end if;
  if v_action = 'update' and not public.fin_can_access('update', null) then return false; end if;
  if v_action = 'delete' and not public.fin_bank_can_delete() then return false; end if;

  v_interval := public.fin_bank_action_window_interval(v_pol.window_value, v_pol.window_unit);
  if v_interval is null then return false; end if;
  if p_created_at is null then return false; end if;

  return now() <= (p_created_at + v_interval);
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
  if not public.fin_bank_can_delete() then raise exception 'Permission denied'; end if;
  if v_line.reconciled then raise exception 'Impossible de supprimer une opération déjà rapprochée.'; end if;
  if not public.fin_bank_action_allowed('delete', coalesce(v_line.recorded_at, v_line.created_at)) then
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

create or replace function public.fin_bank_list_deleted_lines(
  p_account_id uuid default null,
  p_limit integer default 150
)
returns table (
  id uuid,
  account_id uuid,
  account_name text,
  display_no integer,
  op_date date,
  value_date date,
  affectation text,
  libelle text,
  debit numeric,
  credit numeric,
  frais numeric,
  line_kind text,
  transfer_group_id uuid,
  deleted_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if not public.fin_bank_can_delete() then
    raise exception 'Permission denied';
  end if;

  return query
  select
    l.id,
    l.account_id,
    a.name::text as account_name,
    l.display_no,
    l.op_date,
    l.value_date,
    l.affectation::text,
    l.libelle::text,
    l.debit,
    l.credit,
    l.frais,
    l.line_kind::text,
    l.transfer_group_id,
    l.deleted_at
  from public.fin_bank_lines l
  join public.fin_accounts a on a.id = l.account_id
  where l.deleted_at is not null
    and a.account_type = 'BANK'
    and (p_account_id is null or l.account_id = p_account_id)
  order by l.deleted_at desc nulls last
  limit greatest(1, least(coalesce(p_limit, 150), 500));
end;
$$;

create or replace function public.fin_bank_restore_one_line(p_line public.fin_bank_lines)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account public.fin_accounts%rowtype;
  v_outflow numeric;
  v_available numeric;
  v_posted record;
begin
  if p_line.deleted_at is null then
    raise exception 'Operation already active';
  end if;

  select * into v_account from public.fin_accounts where id = p_line.account_id for update;
  if not found or v_account.account_type <> 'BANK' then
    raise exception 'Bank account required';
  end if;
  if not public.fin_bank_can_delete() then
    raise exception 'Permission denied';
  end if;
  if public.fin_period_is_locked(p_line.account_id, p_line.op_date) then
    raise exception 'Financial period is locked';
  end if;

  v_outflow := public.fin_bank_round(coalesce(p_line.credit, 0) + coalesce(p_line.frais, 0));
  v_available := public.fin_bank_sheet_balance(p_line.account_id);
  if v_outflow > v_available + 0.001 then
    raise exception 'Solde insuffisant pour restaurer. Disponible : % DA',
      to_char(v_available, 'FM999999999990.00');
  end if;

  update public.fin_bank_lines
  set
    deleted_at = null,
    debit_tx_id = null,
    credit_tx_id = null,
    frais_tx_id = null,
    updated_at = now()
  where id = p_line.id;

  select * into v_posted from public.fin_bank_post_linked_txs(
    p_line.id,
    v_account,
    p_line.op_date,
    trim(p_line.libelle),
    coalesce(trim(p_line.affectation), ''),
    coalesce(trim(p_line.mode_label), ''),
    coalesce(p_line.debit, 0),
    coalesce(p_line.credit, 0),
    coalesce(p_line.frais, 0)
  );

  update public.fin_bank_lines
  set
    debit_tx_id = v_posted.debit_tx_id,
    credit_tx_id = v_posted.credit_tx_id,
    frais_tx_id = v_posted.frais_tx_id,
    updated_at = now()
  where id = p_line.id;

  perform public.fin_bank_renumber(p_line.account_id);
  perform public.fin_bank_log(
    'RESTAURATION',
    v_account.name,
    'Op ' || coalesce(p_line.display_no::text, p_line.id::text) || ' | ' || p_line.libelle
  );
end;
$$;

create or replace function public.fin_bank_restore_line(p_line_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.fin_bank_lines%rowtype;
  v_sibling public.fin_bank_lines%rowtype;
  v_account public.fin_accounts%rowtype;
  v_ids uuid[] := array[]::uuid[];
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_line
  from public.fin_bank_lines
  where id = p_line_id
  for update;
  if not found then
    raise exception 'Operation not found';
  end if;
  if v_line.deleted_at is null then
    raise exception 'Cette opération n''est pas dans la corbeille.';
  end if;

  select * into v_account from public.fin_accounts where id = v_line.account_id;
  if not found or v_account.account_type <> 'BANK' then
    raise exception 'Bank account required';
  end if;
  if not public.fin_bank_can_delete() then
    raise exception 'Permission denied';
  end if;

  if v_line.transfer_group_id is not null then
    select * into v_sibling
    from public.fin_bank_lines
    where transfer_group_id = v_line.transfer_group_id
      and id <> v_line.id
      and deleted_at is not null
    for update;

    if found then
      if coalesce(v_sibling.debit, 0) > 0 and coalesce(v_line.debit, 0) = 0 then
        perform public.fin_bank_restore_one_line(v_sibling);
        perform public.fin_bank_restore_one_line(v_line);
        v_ids := array[v_sibling.id, v_line.id];
      elsif coalesce(v_line.debit, 0) > 0 and coalesce(v_sibling.debit, 0) = 0 then
        perform public.fin_bank_restore_one_line(v_line);
        perform public.fin_bank_restore_one_line(v_sibling);
        v_ids := array[v_line.id, v_sibling.id];
      else
        perform public.fin_bank_restore_one_line(v_line);
        perform public.fin_bank_restore_one_line(v_sibling);
        v_ids := array[v_line.id, v_sibling.id];
      end if;
    else
      perform public.fin_bank_restore_one_line(v_line);
      v_ids := array[v_line.id];
    end if;
  else
    perform public.fin_bank_restore_one_line(v_line);
    v_ids := array[v_line.id];
  end if;

  return jsonb_build_object(
    'ids', to_jsonb(v_ids),
    'balance', public.fin_bank_sheet_balance(v_line.account_id)
  );
end;
$$;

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
  v_docs_err text;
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
    if not public.fin_bank_action_allowed('update', coalesce(v_line.recorded_at, v_line.created_at)) then
      raise exception 'Délai d''action dépassé : modification non autorisée pour cette opération.';
    end if;
    if p_op_date is distinct from v_line.op_date
       and not public.fin_bank_create_date_allowed(p_op_date) then
      raise exception 'Date d''opération hors fenêtre autorisée pour la saisie.';
    end if;
  else
    if not public.fin_bank_create_date_allowed(p_op_date) then
      raise exception 'Date d''opération hors fenêtre autorisée pour la saisie.';
    end if;
  end if;

  v_docs_err := public.fin_bank_docs_requirement_error(
    p_mode_label, p_mode_url, p_bc_label, p_bc_url, p_fac_label, p_fac_url, p_line_kind,
    p_affectation, p_libelle, p_debit, p_credit, p_frais
  );
  if v_docs_err is not null then
    raise exception '%', v_docs_err;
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

notify pgrst, 'reload schema';

commit;
