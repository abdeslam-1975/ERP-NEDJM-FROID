-- A review slip (closed contract, month before its last day) is produced for
-- checking and is never paid. The transfer guard refuses it even if a batch
-- is assembled outside the screen.

create or replace function public.hr_transfer_line_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slip_status text;
  v_slip_employee uuid;
  v_review boolean;
  v_batch_status text;
  v_batch_decision uuid;
  v_reasons text[];
  d public.sys_decisions%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('hr_transfer_slip:' || new.slip_id::text, 0));
  select s.status_code, s.employee_id, coalesce(s.legal_snapshot->>'review_only', '') = 'true'
    into v_slip_status, v_slip_employee, v_review
  from public.hr_payroll_slips s where s.id = new.slip_id;
  if v_slip_status is null or v_slip_status = 'DRAFT' then
    raise exception 'Bulletin non validé : virement impossible.' using errcode = 'check_violation';
  end if;
  if v_review then
    raise exception 'Bulletin de revue : non payable, virement refusé. · كشف مراجعة: غير قابل للصرف.'
      using errcode = 'check_violation';
  end if;
  select b.status_code, b.decision_id into v_batch_status, v_batch_decision
  from public.hr_payroll_transfer_batches b where b.id = new.batch_id;
  if v_batch_status is distinct from 'GENERATED' then
    raise exception 'Lot % : lignes figées.', v_batch_status using errcode = 'check_violation';
  end if;
  if new.employee_id is distinct from v_slip_employee then
    raise exception 'Ligne de virement : salarié différent de celui du bulletin.' using errcode = 'check_violation';
  end if;
  if new.decision_id is distinct from v_batch_decision then
    raise exception 'Ligne de virement : décision D9 différente de celle du lot.' using errcode = 'check_violation';
  end if;
  if exists (
    select 1
    from public.hr_payroll_transfer_lines l
    join public.hr_payroll_transfer_batches b on b.id = l.batch_id
    where l.slip_id = new.slip_id and l.is_live and b.status_code in ('GENERATED', 'DEPOSITED')
  ) then
    raise exception 'Bulletin déjà inclus dans un lot de virement en cours (généré ou déposé).' using errcode = 'unique_violation';
  end if;

  v_reasons := coalesce(public.hr_transfer_d9_reasons(new.slip_id), '{}'::text[]);
  if cardinality(v_reasons) > 0 then
    if new.decision_id is null then
      raise exception 'Virement bloqué : décision D9 requise (%). L''absence de trace dans l''application ne prouve pas que ce salaire n''a pas été payé.',
        public.hr_transfer_reason_labels(v_reasons)
        using errcode = 'insufficient_privilege';
    end if;
    select * into d from public.sys_decisions where id = new.decision_id;
    if d.id is null or d.type_code <> 'D9' or d.status <> 'DECIDED' or d.chosen_option <> 'REAL_BATCH'
       or public.hr_transfer_decision_flag() is distinct from d.id
       or not ((d.scope->'slip_ids') ? new.slip_id::text) then
      raise exception 'Virement bloqué : la décision D9 ne couvre pas ce bulletin ou n''est pas en cours d''exécution.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif new.decision_id is not null then
    raise exception 'Décision D9 inutile pour ce bulletin : il se vire par un lot ordinaire.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
