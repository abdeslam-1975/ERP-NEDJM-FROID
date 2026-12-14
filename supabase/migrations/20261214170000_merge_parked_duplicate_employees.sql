-- A second import could not see employees whose fiche was not marked done.
-- It parked the original card on '~' || id and created another card with the
-- real matricule. Documents stayed on the parked card. When the two cards are
-- the same person, move the documents onto the card that kept the number and
-- remove the parked card. Cards without that exact twin stay for review.

do $repair$
declare
  blockers bigint;
  left_files bigint;
begin
  create temporary table parked_same_person on commit drop as
  select p.id as parked_id, r.id as real_id
  from public.hr_employees p
  join public.hr_employees r
    on r.matricule not like '~%'
   and upper(trim(r.last_name)) = upper(trim(p.last_name))
   and upper(trim(r.first_name)) = upper(trim(p.first_name))
   and r.hired_at is not distinct from p.hired_at
   and p.birth_date is not distinct from r.birth_date
  where p.matricule like '~%';

  if (select count(*) from parked_same_person) <> (select count(distinct parked_id) from parked_same_person)
     or (select count(*) from parked_same_person) <> (select count(distinct real_id) from parked_same_person) then
    raise exception 'Parked duplicate is not a one-to-one pair.';
  end if;

  select count(*) into blockers
  from (
    select employee_id as id from public.hr_contracts
    union all select employee_id from public.hr_employee_advances
    union all select employee_id from public.hr_correspondences
    union all select employee_id from public.hr_payroll_slips
    union all select employee_id from public.hr_leave_requests
    union all select employee_id from public.hr_leave_adjustments
    union all select employee_id from public.hr_employee_exits
    union all select employee_id from public.hr_doc_issued
    union all select employee_id from public.hr_payroll_transfer_lines
    union all select employee_id from public.hr_payroll_input_changes
    union all select employee_id from public.hr_payroll_slip_versions
    union all select employee_id from public.hr_attendance_import_lines
    union all select employee_id from public.hr_payroll_simulation_slips
    union all select employee_id from public.hr_attendance
    union all select employee_id from public.hr_attendance_lines
    union all select employee_id from public.hr_attendance_sheet_rows
    union all select employee_id from public.hr_attendance_name_aliases
    union all select employee_id from public.hr_attendance_chain_skips
    union all select employee_id from public.hr_salary_assignments
    union all select employee_id from public.hr_salary_exceptions
    union all select employee_id from public.hr_fiche_issues
    union all select employee_id from public.hr_candidates
    union all select employee_id from public.com_draft_adjustments
    union all select beneficiary_employee_id from public.fin_cash_advances
    union all select hr_employee_id from public.contract_consumption_movements
    union all select hr_employee_id from public.contract_penalty_events
  ) linked
  where linked.id in (select parked_id from parked_same_person);

  if blockers > 0 then
    raise exception 'Parked cards still hold work that this repair does not move: %', blockers;
  end if;

  update public.hr_employee_files as kept
  set employee_id = pair.real_id,
      updated_at = now()
  from parked_same_person as pair
  where kept.employee_id = pair.parked_id
    and not exists (
      select 1
      from public.hr_employee_files as other
      where other.employee_id = pair.real_id
        and other.doc_type_code = kept.doc_type_code
    );

  select count(*) into left_files
  from public.hr_employee_files as kept
  join parked_same_person as pair on pair.parked_id = kept.employee_id;

  if left_files > 0 then
    raise exception 'A document could not move onto the kept card: %', left_files;
  end if;

  delete from public.hr_employees as parked
  using parked_same_person as pair
  where parked.id = pair.parked_id;
end
$repair$;
