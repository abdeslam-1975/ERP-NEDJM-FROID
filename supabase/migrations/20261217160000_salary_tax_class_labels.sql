-- Class 5 belongs in the same list the super admin already edits
-- (Paramètres → Listes et codes → Classe cotisable / imposable).
-- Codes 1–5 stay fixed; only the displayed names are renamed from the screen.
-- Existing custom names are kept. The original seeded names are aligned with
-- the short labels the salary screens already show.

begin;

insert into public.hr_catalogs (kind, code, label_ar, label_fr, extra, sort_order, is_active)
values (
  'salary_tax_class',
  '5',
  'الاقتطاعات',
  'Retenues',
  '{"cotisable":false,"taxable":false}'::jsonb,
  5,
  true
)
on conflict (kind, code) do nothing;

update public.hr_catalogs
set label_fr = 'CNAS + IRG', label_ar = 'ضمان + ضريبة'
where kind = 'salary_tax_class' and code = '1'
  and label_fr = 'Salaire Cotisable/Imposable';

update public.hr_catalogs
set label_fr = 'CNAS', label_ar = 'ضمان فقط'
where kind = 'salary_tax_class' and code = '2'
  and label_fr = 'Salaire Cotisable/Non Imposable';

update public.hr_catalogs
set label_fr = 'IRG', label_ar = 'ضريبة فقط'
where kind = 'salary_tax_class' and code = '3'
  and label_fr = 'Salaire Imposable Non Cotisable';

update public.hr_catalogs
set label_fr = 'Ni CNAS ni IRG', label_ar = 'لا ضمان ولا ضريبة'
where kind = 'salary_tax_class' and code = '4'
  and label_fr = 'Salaire Non Cotisable et Non Imposable';

commit;
