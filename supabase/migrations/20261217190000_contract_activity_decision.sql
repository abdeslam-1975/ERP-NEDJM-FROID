-- Classification of a client contract (BTPH / maintenance).
-- The suggestion is computed in the app from the labor lines.
-- Validating or editing it locks the workshop activity used by work contracts and payroll.

begin;

alter table public.ref_contracts
  add column if not exists activity_regime public.activity_regime,
  add column if not exists activity_decision text not null default 'PENDING',
  add column if not exists activity_decided_at timestamptz;

alter table public.ref_contracts
  drop constraint if exists ref_contracts_activity_decision_chk;

alter table public.ref_contracts
  add constraint ref_contracts_activity_decision_chk
  check (activity_decision in ('PENDING', 'VALIDATED', 'REJECTED'));

create or replace function public.apply_site_activity_from_contract(
  p_contract_id uuid,
  p_regime public.activity_regime
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site uuid;
  v_activity uuid;
begin
  select site_id into v_site
  from public.ref_contracts
  where id = p_contract_id;

  if v_site is null then
    raise exception 'Contrat introuvable';
  end if;

  if not public.erp_has_perm_aliased('ref_contracts', 'client_contracts', 'update', v_site) then
    raise exception 'Accès refusé';
  end if;

  select id into v_activity
  from public.ref_activity_codes
  where code = p_regime::text
  order by is_active desc, created_at
  limit 1;

  if v_activity is null then
    raise exception 'Code d''activité % introuvable', p_regime;
  end if;

  update public.ref_sites
  set activity_code_id = v_activity
  where id = v_site;

  update public.ref_contracts
  set activity_regime = p_regime,
      activity_decision = 'VALIDATED',
      activity_decided_at = now()
  where id = p_contract_id;

  update public.hr_contracts
  set activity_code_id = v_activity
  where site_id = v_site
    and status <> 'ENDED';

  return v_activity;
end;
$$;

revoke all on function public.apply_site_activity_from_contract(uuid, public.activity_regime) from public;
grant execute on function public.apply_site_activity_from_contract(uuid, public.activity_regime) to authenticated;

commit;
