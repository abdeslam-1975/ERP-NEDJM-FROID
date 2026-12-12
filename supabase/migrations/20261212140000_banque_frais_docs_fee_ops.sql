-- Bank-fee operations (commissions, statement fees, frais-only amounts)
-- do not require an image. Payments that also carry a fee still need one pièce.

begin;

drop function if exists public.fin_bank_docs_complete(text, text, text, text, text, text, text);
drop function if exists public.fin_bank_docs_requirement_error(text, text, text, text, text, text, text, text, text);

create or replace function public.fin_bank_docs_requirement_error(
  p_mode_label text,
  p_mode_url text,
  p_bc_label text,
  p_bc_url text,
  p_fac_label text,
  p_fac_url text,
  p_line_kind text default 'MANUAL',
  p_affectation text default null,
  p_libelle text default null,
  p_debit numeric default 0,
  p_credit numeric default 0,
  p_frais numeric default 0
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := upper(trim(coalesce(p_line_kind, 'MANUAL')));
  v_any boolean;
  v_text text;
begin
  if auth.uid() is null then
    return 'Session requise.';
  end if;
  if public.fin_bank_is_action_admin() then return null; end if;
  if coalesce(current_setting('app.fin_archive_import', true), '') = '1' then
    return null;
  end if;
  if v_kind in ('VIREMENT', 'IMPORT') then return null; end if;

  if v_kind <> 'CAUTION' then
    v_text := translate(
      lower(coalesce(p_affectation, '') || ' ' || coalesce(p_libelle, '')),
      'àâäáãåçéèêëíìîïóòôöõúùûüýÿñ',
      'aaaaaaceeeeiiiiooooouuuuyyn'
    );
    if position('frais bancaire' in v_text) > 0
       or position('commission' in v_text) > 0
       or position('abonnement ebanking' in v_text) > 0
       or position('abonnement e banking' in v_text) > 0
       or position('demande rlv' in v_text) > 0
       or position('releve' in v_text) > 0
       or position('relvee' in v_text) > 0
       or (
         coalesce(p_debit, 0) = 0
         and coalesce(p_credit, 0) = 0
         and coalesce(p_frais, 0) > 0
       ) then
      return null;
    end if;
  end if;

  v_any :=
    nullif(trim(coalesce(p_mode_url, '')), '') is not null
    or nullif(trim(coalesce(p_bc_url, '')), '') is not null
    or nullif(trim(coalesce(p_fac_url, '')), '') is not null;

  if v_any then return null; end if;

  return 'Pièce jointe manquante : joignez au moins une image/PDF (Mode, Bon de Commande ou Facture).';
end;
$$;

grant execute on function public.fin_bank_docs_requirement_error(
  text, text, text, text, text, text, text, text, text, numeric, numeric, numeric
) to authenticated;

create or replace function public.fin_bank_docs_complete(
  p_mode_label text,
  p_mode_url text,
  p_bc_label text,
  p_bc_url text,
  p_fac_label text,
  p_fac_url text,
  p_line_kind text default 'MANUAL'
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.fin_bank_docs_requirement_error(
    p_mode_label, p_mode_url, p_bc_label, p_bc_url, p_fac_label, p_fac_url, p_line_kind
  ) is null;
$$;

grant execute on function public.fin_bank_docs_complete(text, text, text, text, text, text, text)
  to authenticated;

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
    if not public.fin_bank_action_allowed('update', v_line.created_at) then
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

commit;
