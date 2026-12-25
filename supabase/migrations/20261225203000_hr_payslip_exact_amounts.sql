-- Payslip amounts are stored exactly. Centime columns rounded every saved slip.

alter table public.hr_payroll_slips
  alter column net_target type numeric using net_target,
  alter column gross_amount type numeric using gross_amount,
  alter column employee_ss type numeric using employee_ss,
  alter column employer_ss type numeric using employer_ss,
  alter column cacobatph type numeric using cacobatph,
  alter column irg_amount type numeric using irg_amount,
  alter column net_payable type numeric using net_payable,
  alter column irg_base type numeric using irg_base,
  alter column intemperies_employee type numeric using intemperies_employee,
  alter column intemperies_employer type numeric using intemperies_employer,
  alter column extra_employee type numeric using extra_employee,
  alter column extra_employer type numeric using extra_employer;

alter table public.hr_payroll_slip_lines
  alter column quantity type numeric using quantity,
  alter column unit_amount type numeric using unit_amount,
  alter column amount type numeric using amount;
