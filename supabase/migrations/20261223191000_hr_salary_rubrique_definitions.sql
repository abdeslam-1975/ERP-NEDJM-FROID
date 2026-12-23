-- Optional definition and legal basis for each salary rubric, in French and Arabic.

begin;

alter table public.hr_salary_rubriques
  add column if not exists definition_fr text not null default '',
  add column if not exists definition_ar text not null default '';

alter table public.hr_salary_rubriques
  drop constraint if exists hr_salary_rubriques_definition_fr_len,
  drop constraint if exists hr_salary_rubriques_definition_ar_len;

alter table public.hr_salary_rubriques
  add constraint hr_salary_rubriques_definition_fr_len check (char_length(definition_fr) <= 2000),
  add constraint hr_salary_rubriques_definition_ar_len check (char_length(definition_ar) <= 2000);

commit;
