-- After 1 July 2027, statement and archive imports stay immediate only for the approval admin.

begin;

CREATE OR REPLACE FUNCTION public.fin_bank_import_releve(p_account_id uuid, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_account public.fin_accounts%rowtype;
  v_item jsonb;
  v_date date;
  v_libelle text;
  v_debit numeric;
  v_credit numeric;
  v_line public.fin_bank_lines%rowtype;
  v_matched int := 0;
  v_added int := 0;
  v_db_credit numeric;
  v_found boolean;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_account from public.fin_accounts where id = p_account_id for update;
  if not found or v_account.account_type <> 'BANK' or not v_account.active then
    raise exception 'Active bank account required';
  end if;
  if not public.fin_can_access('update', v_account.site_id) then raise exception 'Permission denied'; end if;
  if public.fin_bank_approval_required() and not public.fin_bank_is_approval_admin() then
    raise exception 'Import du relevé réservé à l''administrateur.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'Invalid statement payload'; end if;

  for v_item in select * from jsonb_array_elements(p_rows)
  loop
    begin
      v_date := nullif(trim(v_item->>'dateOp'), '')::date;
    exception when others then
      v_date := null;
    end;
    if v_date is null then
      begin
        v_date := nullif(trim(v_item->>'dateVal'), '')::date;
      exception when others then
        v_date := null;
      end;
    end if;
    v_libelle := coalesce(nullif(trim(v_item->>'libelle'), ''), 'IMPORT AUTO');
    v_debit := public.fin_bank_round((v_item->>'debit')::numeric);
    v_credit := public.fin_bank_round((v_item->>'credit')::numeric);
    if v_debit = 0 and v_credit = 0 then continue; end if;

    v_found := false;
    for v_line in
      select * from public.fin_bank_lines
      where account_id = p_account_id
        and deleted_at is null
        and public.fin_bank_line_posted(approval_status)
        and not reconciled
      order by op_date, created_at, id
      for update
    loop
      v_db_credit := public.fin_bank_round(v_line.credit + v_line.frais);
      if (v_debit > 0 and public.fin_bank_round(v_line.debit) = v_debit)
         or (v_credit > 0 and v_db_credit = v_credit) then
        update public.fin_bank_lines
        set reconciled = true,
            value_date = coalesce(v_date, value_date),
            updated_at = now()
        where id = v_line.id;
        if v_line.debit_tx_id is not null then
          perform public.fin_set_reconciliation(v_line.debit_tx_id, true, 'IMPORT');
        end if;
        if v_line.credit_tx_id is not null then
          perform public.fin_set_reconciliation(v_line.credit_tx_id, true, 'IMPORT');
        end if;
        if v_line.frais_tx_id is not null then
          perform public.fin_set_reconciliation(v_line.frais_tx_id, true, 'IMPORT');
        end if;
        v_matched := v_matched + 1;
        v_found := true;
        exit;
      end if;
    end loop;

    if not v_found then
      perform public.fin_bank_save_line(
        p_account_id, null, coalesce(v_date, current_date), 'IMPORT AUTO',
        '🔴 ' || v_libelle, v_debit, v_credit, 0,
        '', null, '', null, '', null, 'IMPORT', coalesce(v_date, current_date)
      );
      -- Sheet locks imported rows immediately after insert.
      select * into v_line
      from public.fin_bank_lines
      where account_id = p_account_id
        and deleted_at is null
        and public.fin_bank_line_posted(approval_status)
        and line_kind = 'IMPORT'
        and libelle = '🔴 ' || v_libelle
        and op_date = coalesce(v_date, current_date)
        and debit = v_debit
        and credit = v_credit
      order by created_at desc
      limit 1;
      if found then
        update public.fin_bank_lines
        set reconciled = true, updated_at = now()
        where id = v_line.id;
        if v_line.debit_tx_id is not null then
          perform public.fin_set_reconciliation(v_line.debit_tx_id, true, 'IMPORT');
        end if;
        if v_line.credit_tx_id is not null then
          perform public.fin_set_reconciliation(v_line.credit_tx_id, true, 'IMPORT');
        end if;
        if v_line.frais_tx_id is not null then
          perform public.fin_set_reconciliation(v_line.frais_tx_id, true, 'IMPORT');
        end if;
      end if;
      v_added := v_added + 1;
    end if;
  end loop;

  perform public.fin_bank_log(
    'IMPORT AUTO', v_account.name,
    'Rapprochés: ' || v_matched::text || ' | Ajoutés: ' || v_added::text
  );

  return jsonb_build_object('matched', v_matched, 'added', v_added);
end;
$function$;

CREATE OR REPLACE FUNCTION public.fin_bank_import_archive(p_account_id uuid, p_opening_balance numeric, p_opening_date date, p_rows jsonb, p_mode text DEFAULT 'fill_empty'::text, p_expected_final numeric DEFAULT NULL::numeric, p_allow_negative boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_account public.fin_accounts%rowtype;
  v_item jsonb;
  v_active int := 0;
  v_added int := 0;
  v_deleted int := 0;
  v_line_id uuid;
  v_mode text := lower(coalesce(nullif(trim(p_mode), ''), 'fill_empty'));
  v_bal numeric;
  v_old_line public.fin_bank_lines%rowtype;
  v_display_no int;
  v_created_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if v_mode not in ('fill_empty', 'replace') then
    raise exception 'Invalid archive mode';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid archive payload';
  end if;
  if p_opening_date is null then raise exception 'Opening date required'; end if;

  select * into v_account from public.fin_accounts where id = p_account_id for update;
  if not found or v_account.account_type <> 'BANK' or not v_account.active then
    raise exception 'Active bank account required';
  end if;
  if not public.fin_can_access('update', v_account.site_id) then
    raise exception 'Permission denied';
  end if;
  if public.fin_bank_approval_required() and not public.fin_bank_is_approval_admin() then
    raise exception 'Import archive réservé à l''administrateur.';
  end if;
  if v_mode = 'replace' and not public.fin_can_access('delete', v_account.site_id) then
    raise exception 'Permission denied';
  end if;

  select count(*)::int into v_active
  from public.fin_bank_lines
  where account_id = p_account_id and deleted_at is null;

  if v_mode = 'fill_empty' and v_active > 0 then
    raise exception 'Compte non vide (% opérations). Utilisez le mode replace.', v_active;
  end if;

  perform set_config('app.fin_archive_import', '1', true);

  if v_mode = 'replace' and v_active > 0 then
    for v_old_line in
      select * from public.fin_bank_lines
      where account_id = p_account_id and deleted_at is null
      order by op_date desc, created_at desc, id desc
    loop
      perform public.fin_bank_delete_line(v_old_line.id);
      v_deleted := v_deleted + 1;
    end loop;
  end if;

  update public.fin_accounts
  set
    opening_balance = public.fin_bank_round(coalesce(p_opening_balance, 0)),
    opening_date = p_opening_date,
    allow_negative = coalesce(p_allow_negative, allow_negative, false),
    updated_at = now()
  where id = p_account_id;

  select * into v_account from public.fin_accounts where id = p_account_id;

  for v_item in select * from jsonb_array_elements(p_rows)
  loop
    if public.fin_bank_round(coalesce((v_item->>'debit')::numeric, 0)) = 0
       and public.fin_bank_round(coalesce((v_item->>'credit')::numeric, 0)) = 0
       and public.fin_bank_round(coalesce((v_item->>'frais')::numeric, 0)) = 0 then
      continue;
    end if;

    v_added := v_added + 1;
    begin
      v_display_no := nullif(trim(v_item->>'display_no'), '')::int;
    exception when others then
      v_display_no := null;
    end;
    if v_display_no is null or v_display_no < 1 then
      v_display_no := v_added;
    end if;

    -- Stable chronology for UI order + future renumber: archive sequence wins over UUID.
    v_created_at := (p_opening_date::timestamp + make_interval(secs => v_display_no))
      at time zone 'Africa/Algiers';

    select (public.fin_bank_save_line(
      p_account_id,
      null,
      (v_item->>'op_date')::date,
      coalesce(v_item->>'affectation', ''),
      coalesce(nullif(trim(v_item->>'libelle'), ''), 'IMPORT ARCHIVE'),
      coalesce((v_item->>'debit')::numeric, 0),
      coalesce((v_item->>'credit')::numeric, 0),
      coalesce((v_item->>'frais')::numeric, 0),
      coalesce(v_item->>'bc_label', ''),
      nullif(v_item->>'bc_url', ''),
      coalesce(v_item->>'mode_label', ''),
      nullif(v_item->>'mode_url', ''),
      coalesce(v_item->>'fac_label', ''),
      nullif(v_item->>'fac_url', ''),
      'MANUAL',
      coalesce(nullif(v_item->>'value_date', ''), v_item->>'op_date')::date
    )->>'id')::uuid into v_line_id;

    update public.fin_bank_lines
    set
      display_no = v_display_no,
      created_at = v_created_at,
      reconciled = coalesce((v_item->>'reconciled')::boolean, false),
      updated_at = now()
    where id = v_line_id;
  end loop;

  -- Do NOT call fin_bank_renumber: archive N° must stay exact.
  v_bal := public.fin_bank_sheet_balance(p_account_id);

  if p_expected_final is not null
     and abs(public.fin_bank_round(v_bal) - public.fin_bank_round(p_expected_final)) > 0.02 then
    raise exception 'Solde final archive incorrect: obtenu % / attendu %',
      to_char(public.fin_bank_round(v_bal), 'FM999999999990.00'),
      to_char(public.fin_bank_round(p_expected_final), 'FM999999999990.00');
  end if;

  perform public.fin_bank_log(
    'IMPORT ARCHIVE',
    v_account.name,
    format('mode=%s | ajoutés=%s | supprimés=%s | ouverture=%s | solde=%s | N° archivés',
      v_mode, v_added, v_deleted,
      to_char(public.fin_bank_round(coalesce(p_opening_balance, 0)), 'FM999999999990.00'),
      to_char(public.fin_bank_round(v_bal), 'FM999999999990.00'))
  );

  return jsonb_build_object(
    'account_id', p_account_id,
    'mode', v_mode,
    'added', v_added,
    'deleted', v_deleted,
    'opening_balance', public.fin_bank_round(coalesce(p_opening_balance, 0)),
    'final_balance', public.fin_bank_round(v_bal)
  );
end;
$function$;

notify pgrst, 'reload schema';

commit;
