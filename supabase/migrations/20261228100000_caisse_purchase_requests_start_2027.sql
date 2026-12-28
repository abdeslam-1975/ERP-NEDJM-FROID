-- Les demandes d'achat caisse démarrent le 1er janvier 2027 à 00:00 (heure d'Alger).
-- Les achats enregistrés avant cette date restent hors règle.

begin;

update public.caisse_settings
set purchase_rule_active_from = timestamp '2027-01-01 00:00:00' at time zone 'Africa/Algiers'
where id = 1;

commit;
