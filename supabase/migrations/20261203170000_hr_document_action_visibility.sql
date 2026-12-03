-- Document registers and the existing contract-row buttons stay visible.
-- « Supprimer » is left unseen, so it stays closed until the super admin opens it in Droits par rôle.

insert into public.sys_ui_catalog_seen (item_key)
values
  ('hr_documents.fiches'),
  ('hr_documents.contrats'),
  ('hr_documents.missions'),
  ('hr_documents.conges'),
  ('hr_documents.bulletins'),
  ('hr_documents.autres'),
  ('btn_rh_contract_row.view'),
  ('btn_rh_contract_row.edit'),
  ('btn_rh_contract_row.print'),
  ('btn_rh_contract_row.archive')
on conflict (item_key) do nothing;
