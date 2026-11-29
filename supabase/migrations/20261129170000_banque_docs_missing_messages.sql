-- Return a precise missing-documents message (null = OK).

begin;

create or replace function public.fin_bank_docs_requirement_error(
  p_mode_label text,
  p_mode_url text,
  p_bc_label text,
  p_bc_url text,
  p_fac_label text,
  p_fac_url text,
  p_line_kind text default 'MANUAL'
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := upper(trim(coalesce(p_line_kind, 'MANUAL')));
  v_mode text := trim(coalesce(p_mode_label, ''));
  v_bc text := trim(coalesce(p_bc_label, ''));
  v_fac text := trim(coalesce(p_fac_label, ''));
  v_mode_parts text[] := array[]::text[];
  v_bc_parts text[] := array[]::text[];
  v_fac_parts text[] := array[]::text[];
  v_msgs text[] := array[]::text[];
  v_mode_type text;
  v_mode_num text;
  v_bc_num text;
  v_bc_date text;
  v_fac_num text;
  v_fac_date text;
begin
  if auth.uid() is null then
    return 'Session requise.';
  end if;
  if public.fin_bank_is_action_admin() then return null; end if;
  if coalesce(current_setting('app.fin_archive_import', true), '') = '1' then
    return null;
  end if;
  if v_kind in ('VIREMENT', 'IMPORT') then return null; end if;

  -- Mode: "TYPE N° 123"
  if v_mode ~* '\S+\s+N°\s+\S+' then
    v_mode_type := trim(regexp_replace(v_mode, '\s+N°\s+.*$', '', 'i'));
    v_mode_num := trim(regexp_replace(v_mode, '^.*\s+N°\s+', '', 'i'));
  else
    v_mode_type := nullif(trim(split_part(v_mode, ' N°', 1)), '');
    v_mode_num := null;
    if v_mode ~* 'N°' then
      v_mode_num := nullif(trim(regexp_replace(v_mode, '^.*N°\s*', '', 'i')), '');
    end if;
  end if;
  if coalesce(v_mode_type, '') = '' then v_mode_parts := array_append(v_mode_parts, 'type'); end if;
  if coalesce(v_mode_num, '') = '' then v_mode_parts := array_append(v_mode_parts, 'N°'); end if;
  if nullif(trim(coalesce(p_mode_url, '')), '') is null then
    v_mode_parts := array_append(v_mode_parts, 'pièce jointe');
  end if;
  if cardinality(v_mode_parts) > 0 then
    v_msgs := array_append(
      v_msgs,
      'Mode de paiement manquant : ' || array_to_string(v_mode_parts, ', ') || '.'
    );
  end if;

  -- BC
  if v_bc ~* '^BC\s*N°\s+.+\s+du\s+\d{2}/\d{2}/\d{4}$' then
    v_bc_num := 'ok';
    v_bc_date := 'ok';
  else
    if v_bc ~* 'N°\s*\S+' then v_bc_num := 'ok'; else v_bc_parts := array_append(v_bc_parts, 'N°'); end if;
    if v_bc ~* '\d{2}/\d{2}/\d{4}' then v_bc_date := 'ok'; else v_bc_parts := array_append(v_bc_parts, 'date'); end if;
  end if;
  if nullif(trim(coalesce(p_bc_url, '')), '') is null then
    v_bc_parts := array_append(v_bc_parts, 'pièce jointe');
  end if;

  -- FAC
  if v_fac ~* '^FAC\s*N°\s+.+\s+du\s+\d{2}/\d{2}/\d{4}$' then
    v_fac_num := 'ok';
    v_fac_date := 'ok';
  else
    if v_fac ~* 'N°\s*\S+' then v_fac_num := 'ok'; else v_fac_parts := array_append(v_fac_parts, 'N°'); end if;
    if v_fac ~* '\d{2}/\d{2}/\d{4}' then v_fac_date := 'ok'; else v_fac_parts := array_append(v_fac_parts, 'date'); end if;
  end if;
  if nullif(trim(coalesce(p_fac_url, '')), '') is null then
    v_fac_parts := array_append(v_fac_parts, 'pièce jointe');
  end if;

  -- Complete means no missing parts
  if cardinality(v_bc_parts) > 0 and cardinality(v_fac_parts) > 0 then
    v_msgs := array_append(
      v_msgs,
      'Facture ou Bon de Commande requis (l''un des deux). BC manquant : '
        || array_to_string(v_bc_parts, ', ')
        || '. FAC manquant : '
        || array_to_string(v_fac_parts, ', ')
        || '.'
    );
  end if;

  if cardinality(v_msgs) = 0 then return null; end if;
  return array_to_string(v_msgs, ' ');
end;
$$;

grant execute on function public.fin_bank_docs_requirement_error(text, text, text, text, text, text, text)
  to authenticated;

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

-- Patch save_line to raise the precise message.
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
    p_mode_label, p_mode_url, p_bc_label, p_bc_url, p_fac_label, p_fac_url, p_line_kind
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
