-- From 1 July 2027 (Africa/Algiers), a bank operation stays pending until
-- abdeslam@nedjm-froid.com approves it. Pending lines do not change balances.

begin;

alter table public.fin_bank_lines
  add column if not exists approval_status text not null default 'approved',
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references public.sys_users(id),
  add column if not exists rejected_at timestamptz,
  add column if not exists rejected_by uuid references public.sys_users(id);

alter table public.fin_bank_lines
  drop constraint if exists fin_bank_lines_approval_status_check;

alter table public.fin_bank_lines
  add constraint fin_bank_lines_approval_status_check
  check (approval_status in ('pending', 'approved', 'rejected'));

update public.fin_bank_lines
set approval_status = 'approved'
where approval_status is null;

create index if not exists fin_bank_lines_approval_idx
  on public.fin_bank_lines (account_id, approval_status)
  where deleted_at is null;

create or replace function public.fin_bank_approval_required()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select (timezone('Africa/Algiers', now()))::date >= date '2027-07-01';
$$;

create or replace function public.fin_bank_is_approval_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.sys_users u
    where u.id = auth.uid()
      and lower(u.email) = 'abdeslam@nedjm-froid.com'
      and u.status = 'ACTIVE'
  );
$$;

create or replace function public.fin_bank_line_posted(p_status text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_status, 'approved') = 'approved';
$$;

revoke all on function public.fin_bank_approval_required() from public;
revoke all on function public.fin_bank_is_approval_admin() from public;
revoke all on function public.fin_bank_line_posted(text) from public;
grant execute on function public.fin_bank_approval_required() to authenticated;
grant execute on function public.fin_bank_is_approval_admin() to authenticated;
grant execute on function public.fin_bank_line_posted(text) to authenticated;

create or replace function public.fin_bank_sheet_balance(p_account_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_opening numeric := 0;
  v_sum numeric := 0;
begin
  select coalesce(a.opening_balance, 0) into v_opening
  from public.fin_accounts a
  where a.id = p_account_id;
  if not found then return 0; end if;

  select coalesce(sum(public.fin_bank_round(l.debit - l.credit - l.frais)), 0)
  into v_sum
  from public.fin_bank_lines l
  where l.account_id = p_account_id
    and l.deleted_at is null
    and public.fin_bank_line_posted(l.approval_status);

  return public.fin_bank_round(v_opening + v_sum);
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
  v_status text := 'approved';
  v_was_posted boolean := true;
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
    if v_line.approval_status = 'rejected' then
      raise exception 'Opération refusée : modification impossible.';
    end if;
    if v_line.reconciled then raise exception 'Impossible de modifier une opération déjà rapprochée.'; end if;
    if not public.fin_bank_action_allowed('update', coalesce(v_line.recorded_at, v_line.created_at)) then
      raise exception 'Délai d''action dépassé : modification non autorisée pour cette opération.';
    end if;
    if p_op_date is distinct from v_line.op_date
       and not public.fin_bank_create_date_allowed(p_op_date) then
      raise exception 'Date d''opération hors fenêtre autorisée pour la saisie.';
    end if;
    v_was_posted := public.fin_bank_line_posted(v_line.approval_status);
    -- An approved line keeps the current edit rules. A pending line stays pending.
    v_status := case when v_was_posted then 'approved' else 'pending' end;
  else
    if not public.fin_bank_create_date_allowed(p_op_date) then
      raise exception 'Date d''opération hors fenêtre autorisée pour la saisie.';
    end if;
    if v_skip_balance
       or not public.fin_bank_approval_required()
       or public.fin_bank_is_approval_admin() then
      v_status := 'approved';
    else
      v_status := 'pending';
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
  if v_is_edit and v_was_posted then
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
    if v_was_posted then
      perform public.fin_bank_reverse_linked_txs(v_line);
    end if;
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
      approval_status = v_status,
      updated_at = now()
    where id = v_id;
    perform public.fin_bank_log('MODIFICATION', v_account.name, 'Op ' || v_id::text || ' | ' || trim(p_libelle));
  else
    v_id := gen_random_uuid();
    insert into public.fin_bank_lines (
      id, account_id, op_date, value_date, affectation, bc_label, bc_url,
      mode_label, mode_url, fac_label, fac_url, libelle, debit, credit, frais,
      line_kind, created_by, approval_status, approved_at, approved_by
    ) values (
      v_id, p_account_id, p_op_date, coalesce(p_value_date, p_op_date),
      coalesce(trim(p_affectation), ''), coalesce(trim(p_bc_label), ''), nullif(trim(p_bc_url), ''),
      coalesce(trim(p_mode_label), ''), nullif(trim(p_mode_url), ''),
      coalesce(trim(p_fac_label), ''), nullif(trim(p_fac_url), ''),
      trim(p_libelle), p_debit, p_credit, p_frais, coalesce(p_line_kind, 'MANUAL'), auth.uid(),
      v_status,
      case when v_status = 'approved' then now() else null end,
      case when v_status = 'approved' then auth.uid() else null end
    );
    perform public.fin_bank_log(
      case when v_status = 'pending' then 'AJOUT_ATTENTE' else 'AJOUT' end,
      v_account.name,
      'Libellé: ' || trim(p_libelle)
    );
  end if;

  if v_status = 'approved' then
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
  end if;

  if not v_skip_renumber then
    perform public.fin_bank_renumber(p_account_id);
  end if;

  return jsonb_build_object(
    'id', v_id,
    'balance', public.fin_bank_sheet_balance(p_account_id),
    'approval_status', v_status
  );
end;
$$;

create or replace function public.fin_bank_post_approved_line(p_line_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.fin_bank_lines%rowtype;
  v_account public.fin_accounts%rowtype;
  v_outflow numeric;
  v_available numeric;
  v_posted record;
begin
  select * into v_line
  from public.fin_bank_lines
  where id = p_line_id and deleted_at is null
  for update;
  if not found then raise exception 'Operation not found'; end if;
  if v_line.approval_status <> 'pending' then
    raise exception 'Cette opération n''est pas en attente.';
  end if;

  select * into v_account from public.fin_accounts where id = v_line.account_id for update;
  if not found or v_account.account_type <> 'BANK' then
    raise exception 'Bank account required';
  end if;
  if public.fin_period_is_locked(v_line.account_id, v_line.op_date) then
    raise exception 'Financial period is locked';
  end if;

  v_outflow := public.fin_bank_round(coalesce(v_line.credit, 0) + coalesce(v_line.frais, 0));
  v_available := public.fin_bank_sheet_balance(v_line.account_id);
  if not coalesce(v_account.allow_negative, false)
     and v_outflow > v_available + 0.001 then
    raise exception 'Solde insuffisant pour approuver. Disponible : % DA',
      to_char(v_available, 'FM999999999990.00');
  end if;

  select * into v_posted from public.fin_bank_post_linked_txs(
    v_line.id,
    v_account,
    v_line.op_date,
    trim(v_line.libelle),
    coalesce(trim(v_line.affectation), ''),
    coalesce(trim(v_line.mode_label), ''),
    coalesce(v_line.debit, 0),
    coalesce(v_line.credit, 0),
    coalesce(v_line.frais, 0)
  );

  update public.fin_bank_lines
  set
    approval_status = 'approved',
    approved_at = now(),
    approved_by = auth.uid(),
    rejected_at = null,
    rejected_by = null,
    debit_tx_id = v_posted.debit_tx_id,
    credit_tx_id = v_posted.credit_tx_id,
    frais_tx_id = v_posted.frais_tx_id,
    updated_at = now()
  where id = v_line.id;

  perform public.fin_bank_log(
    'APPROBATION',
    v_account.name,
    'Op ' || coalesce(v_line.display_no::text, v_line.id::text) || ' | ' || v_line.libelle
  );
end;
$$;

create or replace function public.fin_bank_approve_line(p_line_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.fin_bank_lines%rowtype;
  v_ids uuid[] := array[]::uuid[];
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.fin_bank_is_approval_admin() then
    raise exception 'Approbation réservée à l''administrateur.';
  end if;

  select * into v_line
  from public.fin_bank_lines
  where id = p_line_id and deleted_at is null
  for update;
  if not found then raise exception 'Operation not found'; end if;
  if v_line.approval_status <> 'pending' then
    raise exception 'Cette opération n''est pas en attente.';
  end if;

  if v_line.transfer_group_id is null then
    v_ids := array[v_line.id];
  else
    select coalesce(array_agg(id order by credit desc, id), array[]::uuid[])
    into v_ids
    from public.fin_bank_lines
    where transfer_group_id = v_line.transfer_group_id
      and deleted_at is null
      and approval_status = 'pending';
  end if;

  -- Debit the source account before crediting the destination.
  foreach v_id in array v_ids loop
    perform public.fin_bank_post_approved_line(v_id);
  end loop;

  return jsonb_build_object('ids', to_jsonb(v_ids));
end;
$$;

create or replace function public.fin_bank_reject_line(p_line_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.fin_bank_lines%rowtype;
  v_account public.fin_accounts%rowtype;
  v_ids uuid[] := array[]::uuid[];
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.fin_bank_is_approval_admin() then
    raise exception 'Refus réservé à l''administrateur.';
  end if;

  select * into v_line
  from public.fin_bank_lines
  where id = p_line_id and deleted_at is null
  for update;
  if not found then raise exception 'Operation not found'; end if;
  if v_line.approval_status <> 'pending' then
    raise exception 'Cette opération n''est pas en attente.';
  end if;

  if v_line.transfer_group_id is null then
    v_ids := array[v_line.id];
  else
    select coalesce(array_agg(id), array[]::uuid[])
    into v_ids
    from public.fin_bank_lines
    where transfer_group_id = v_line.transfer_group_id
      and deleted_at is null
      and approval_status = 'pending';
  end if;

  foreach v_id in array v_ids loop
    update public.fin_bank_lines
    set
      approval_status = 'rejected',
      rejected_at = now(),
      rejected_by = auth.uid(),
      deleted_at = now(),
      updated_at = now()
    where id = v_id
      and deleted_at is null
      and approval_status = 'pending';

    select * into v_line from public.fin_bank_lines where id = v_id;
    select * into v_account from public.fin_accounts where id = v_line.account_id;
    perform public.fin_bank_renumber(v_line.account_id);
    perform public.fin_bank_log(
      'REFUS',
      v_account.name,
      'Op ' || coalesce(v_line.display_no::text, v_id::text) || ' | ' || v_line.libelle
    );
  end loop;

  return jsonb_build_object('ids', to_jsonb(v_ids));
end;
$$;

create or replace function public.fin_bank_delete_line(p_line_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.fin_bank_lines%rowtype;
  v_sibling public.fin_bank_lines%rowtype;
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

  if public.fin_bank_line_posted(v_line.approval_status) then
    perform public.fin_bank_reverse_linked_txs(v_line);
  end if;
  update public.fin_bank_lines set
    deleted_at = now(),
    debit_tx_id = null,
    credit_tx_id = null,
    frais_tx_id = null,
    updated_at = now()
  where id = p_line_id;

  if v_line.approval_status = 'pending' and v_line.transfer_group_id is not null then
    select * into v_sibling
    from public.fin_bank_lines
    where transfer_group_id = v_line.transfer_group_id
      and id <> v_line.id
      and deleted_at is null
      and approval_status = 'pending'
    for update;
    if found then
      update public.fin_bank_lines set
        deleted_at = now(),
        debit_tx_id = null,
        credit_tx_id = null,
        frais_tx_id = null,
        updated_at = now()
      where id = v_sibling.id;
      perform public.fin_bank_renumber(v_sibling.account_id);
    end if;
  end if;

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
  v_posted_line boolean := public.fin_bank_line_posted(p_line.approval_status);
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

  if v_posted_line then
    v_outflow := public.fin_bank_round(coalesce(p_line.credit, 0) + coalesce(p_line.frais, 0));
    v_available := public.fin_bank_sheet_balance(p_line.account_id);
    if v_outflow > v_available + 0.001 then
      raise exception 'Solde insuffisant pour restaurer. Disponible : % DA',
        to_char(v_available, 'FM999999999990.00');
    end if;
  end if;

  update public.fin_bank_lines
  set
    deleted_at = null,
    debit_tx_id = null,
    credit_tx_id = null,
    frais_tx_id = null,
    approval_status = case
      when p_line.approval_status = 'rejected' then 'pending'
      else coalesce(p_line.approval_status, 'approved')
    end,
    rejected_at = case when p_line.approval_status = 'rejected' then null else rejected_at end,
    rejected_by = case when p_line.approval_status = 'rejected' then null else rejected_by end,
    updated_at = now()
  where id = p_line.id;

  if v_posted_line then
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
  end if;

  perform public.fin_bank_renumber(p_line.account_id);
  perform public.fin_bank_log(
    'RESTAURATION',
    v_account.name,
    'Op ' || coalesce(p_line.display_no::text, p_line.id::text) || ' | ' || p_line.libelle
  );
end;
$$;

create or replace function public.fin_bank_set_rapprochement(
  p_line_id uuid,
  p_reconciled boolean,
  p_value_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.fin_bank_lines%rowtype;
  v_account public.fin_accounts%rowtype;
  v_date date;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_line from public.fin_bank_lines where id = p_line_id and deleted_at is null for update;
  if not found then raise exception 'Operation not found'; end if;
  if not public.fin_bank_line_posted(v_line.approval_status) then
    raise exception 'Impossible de rapprocher une opération non approuvée.';
  end if;
  select * into v_account from public.fin_accounts where id = v_line.account_id;
  if not public.fin_can_access('update', v_account.site_id) then raise exception 'Permission denied'; end if;

  if p_reconciled then
    v_date := coalesce(p_value_date, v_line.value_date, v_line.op_date);
    update public.fin_bank_lines
    set reconciled = true, value_date = v_date, updated_at = now()
    where id = p_line_id;
    if v_line.debit_tx_id is not null then
      perform public.fin_set_reconciliation(v_line.debit_tx_id, true, 'RAPP');
    end if;
    if v_line.credit_tx_id is not null then
      perform public.fin_set_reconciliation(v_line.credit_tx_id, true, 'RAPP');
    end if;
    if v_line.frais_tx_id is not null then
      perform public.fin_set_reconciliation(v_line.frais_tx_id, true, 'RAPP');
    end if;
    perform public.fin_bank_log('RAPPROCHEMENT', v_account.name, 'Op ' || coalesce(v_line.display_no::text, p_line_id::text));
  else
    update public.fin_bank_lines
    set reconciled = false, value_date = op_date, updated_at = now()
    where id = p_line_id;
    if v_line.debit_tx_id is not null then
      perform public.fin_set_reconciliation(v_line.debit_tx_id, false, null);
    end if;
    if v_line.credit_tx_id is not null then
      perform public.fin_set_reconciliation(v_line.credit_tx_id, false, null);
    end if;
    if v_line.frais_tx_id is not null then
      perform public.fin_set_reconciliation(v_line.frais_tx_id, false, null);
    end if;
    perform public.fin_bank_log('ANNULATION_RAPP', v_account.name, 'Op ' || coalesce(v_line.display_no::text, p_line_id::text));
  end if;

  return jsonb_build_object('id', p_line_id, 'reconciled', p_reconciled);
end;
$$;

revoke all on function public.fin_bank_post_approved_line(uuid) from public;
revoke all on function public.fin_bank_approve_line(uuid) from public;
revoke all on function public.fin_bank_reject_line(uuid) from public;
grant execute on function public.fin_bank_approve_line(uuid) to authenticated;
grant execute on function public.fin_bank_reject_line(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
