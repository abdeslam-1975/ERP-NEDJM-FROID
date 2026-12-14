-- The user chooses, when asking for a payslip, whether it is for review or for
-- payment. The choice is stored on the pending D3/D4 and kept when that
-- decision is refreshed, so a later recalculation does not flip it.

create or replace function public.hr_payroll_set_slip_purpose(
  p_decision uuid,
  p_purpose text,
  p_employee uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  d public.sys_decisions%rowtype;
  v_map jsonb;
begin
  if auth.uid() is null or not public.sys_user_is_active() then
    raise exception 'Session requise.' using errcode = 'insufficient_privilege';
  end if;
  if p_purpose is distinct from 'review' and p_purpose is distinct from 'payment' then
    raise exception 'Choix de bulletin invalide.' using errcode = 'check_violation';
  end if;
  select * into d from public.sys_decisions where id = p_decision for update;
  if not found or d.type_code not in ('D3', 'D4') then
    raise exception 'Décision de paie introuvable.' using errcode = 'no_data_found';
  end if;
  if d.status <> 'PENDING' then
    raise exception 'Décision déjà prise : le choix revue ou paiement ne peut plus changer. · القرار اتُّخذ: لا يمكن تغيير المراجعة أو الصرف.'
      using errcode = 'check_violation';
  end if;
  if d.requested_by is distinct from auth.uid()
     and not public.erp_has_perm('hr_payroll', 'update', d.site_id) then
    raise exception 'Choix du bulletin non autorisé.' using errcode = 'insufficient_privilege';
  end if;
  if p_employee is null then
    update public.sys_decisions
      set scope = (scope - 'payslip_purposes') || jsonb_build_object('payslip_purpose', p_purpose)
      where id = p_decision;
  else
    v_map := coalesce(d.scope->'payslip_purposes', '{}'::jsonb)
      || jsonb_build_object(p_employee::text, p_purpose);
    update public.sys_decisions
      set scope = scope || jsonb_build_object('payslip_purposes', v_map)
      where id = p_decision;
  end if;
end;
$$;

revoke all on function public.hr_payroll_set_slip_purpose(uuid, text, uuid) from public, anon;
grant execute on function public.hr_payroll_set_slip_purpose(uuid, text, uuid) to authenticated;

-- Keep the choice when a recalculation request rebuilds its scope.
create or replace function public.hr_payroll_upsert_recalc_request(p_run uuid, p_source text, p_whole_run boolean)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.hr_payroll_runs%rowtype;
  v_key text;
  v_open public.sys_decisions%rowtype;
  v_has_open boolean;
  v_whole boolean;
  v_changes jsonb;
  v_emps jsonb;
  v_scope jsonb;
  v_ctx jsonb;
  v_fp text;
  v_site_name text;
  v_id uuid;
begin
  select * into r from public.hr_payroll_runs where id = p_run;
  if not found or r.status_code <> 'DRAFT' then
    return null;
  end if;
  v_key := 'D3:' || p_run::text;
  select * into v_open from public.sys_decisions
  where dedupe_key = v_key and status in ('PENDING', 'DECIDED')
  for update;
  v_has_open := found;

  v_whole := coalesce(p_whole_run, false)
    or (v_has_open and v_open.status = 'PENDING' and coalesce((v_open.scope->>'whole_run')::boolean, false))
    or exists (
      select 1 from public.hr_payroll_input_changes c
      where c.run_id = p_run and c.resolved_at is null and c.employee_id is null
    );
  select coalesce(jsonb_agg(c.id order by c.id), '[]'::jsonb) into v_changes
  from public.hr_payroll_input_changes c
  where c.run_id = p_run and c.resolved_at is null;
  if jsonb_array_length(v_changes) = 0 and not v_whole then
    return null;
  end if;
  select coalesce(jsonb_agg(distinct c.employee_id), '[]'::jsonb) into v_emps
  from public.hr_payroll_input_changes c
  where c.run_id = p_run and c.resolved_at is null and c.employee_id is not null;

  v_fp := public.hr_payroll_recalc_fingerprint(p_run);
  v_scope := jsonb_build_object(
    'change_ids', v_changes,
    'employee_ids', case when v_whole then null else v_emps end,
    'whole_run', v_whole
  );
  if v_has_open and v_open.scope ? 'payslip_purpose' then
    v_scope := v_scope || jsonb_build_object('payslip_purpose', v_open.scope->'payslip_purpose');
  end if;
  if v_has_open and v_open.scope ? 'payslip_purposes' then
    v_scope := v_scope || jsonb_build_object('payslip_purposes', v_open.scope->'payslip_purposes');
  end if;
  select s.name_fr into v_site_name from public.ref_sites s where s.id = r.site_id;
  v_ctx := jsonb_build_object(
    'site_name', coalesce(v_site_name, 'Tous les chantiers'),
    'period_nature', public.sys_period_nature(r.period_year, r.period_month),
    'slip_count', (select count(*) from public.hr_payroll_slips s where s.run_id = p_run),
    'changes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source', c.source,
        'detail', c.detail,
        'employee_id', c.employee_id,
        'employee', case when e.id is null then null else trim(coalesce(e.matricule, '') || ' ' || coalesce(e.last_name, '') || ' ' || coalesce(e.first_name, '')) end,
        'changed_at', c.changed_at
      ) order by c.changed_at)
      from public.hr_payroll_input_changes c
      left join public.hr_employees e on e.id = c.employee_id
      where c.run_id = p_run and c.resolved_at is null
    ), '[]'::jsonb)
  );

  if v_has_open and v_open.status = 'PENDING' then
    update public.sys_decisions set scope = v_scope, context = v_ctx, fingerprint = v_fp where id = v_open.id;
    return v_open.id;
  end if;
  if v_has_open then
    if v_open.fingerprint = v_fp then
      return v_open.id;
    end if;
    perform public.sys_decision_close_internal(v_open.id, 'INVALIDATED', 'Données de paie modifiées après la décision.');
  end if;

  insert into public.sys_decisions (
    type_code, dedupe_key, period_year, period_month, site_id, run_id, scope, context, options, fingerprint,
    request_source, requested_by
  )
  select 'D3', v_key, r.period_year, r.period_month, r.site_id, p_run, v_scope, v_ctx, t.options, v_fp,
         p_source, auth.uid()
  from public.sys_decision_types t
  where t.code = 'D3'
  returning id into v_id;

  perform public.sys_notify(
    'DECISION_PENDING',
    format('Paie brouillon %s — %s modifiée depuis son calcul', public.sys_period_label(r.period_year, r.period_month), coalesce(v_site_name, 'tous les chantiers')),
    case when p_source = 'MANUAL'
      then 'Recalcul demandé depuis l''écran Paie. Aucun recalcul n''a été fait : votre décision est requise.'
      else 'Des données ont changé depuis le calcul. Aucun recalcul automatique : votre décision est requise.'
    end,
    '/decisions/' || v_id,
    null,
    'decision_payroll_recalc',
    v_id
  );
  return v_id;
end;
$$;
