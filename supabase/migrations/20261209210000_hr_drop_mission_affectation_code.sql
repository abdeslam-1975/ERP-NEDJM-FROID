-- The ordre de mission no longer collects « Code affectation / رمز التعيين ».

begin;

update public.doc_templates
set html = regexp_replace(
  html,
  E'\\s*<div class="om-row"><div class="om-fr">Code affectation :</div><div class="om-val" data-field="code_affectation"></div><div class="om-ar">رمز التعيين :</div></div>',
  '',
  'g'
)
where doc_type = 'ordre_mission'
  and html like '%data-field="code_affectation"%';

notify pgrst, 'reload schema';

commit;
