-- Temporary default ACTION window for non-admin Banque users: 2 years.
-- Admin can tighten later via GESTION SYSTÈME → Utilisateurs.

begin;

update public.fin_bank_action_policies
set
  window_value = 2,
  window_unit = 'year',
  updated_at = now()
where active;

commit;
