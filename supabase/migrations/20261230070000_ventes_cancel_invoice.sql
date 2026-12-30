-- Ventes: cancel an issued SAL invoice (EMISE → ANNULEE).
-- Uses can_cancel via sal_can('delete'). Does not touch Banque, Caisse, or contracts.

begin;

create or replace function public.sal_invoice_cancel(p_invoice_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status public.sal_invoice_status;
  v_number text;
  v_paid numeric(18,2);
begin
  if auth.uid() is null then
    raise exception 'Session requise';
  end if;
  if not public.sal_can('delete') then
    raise exception 'Annulation refusée (droits Ventes)';
  end if;

  select status, number
    into v_status, v_number
  from public.sal_invoices
  where id = p_invoice_id
  for update;

  if v_status is null then
    raise exception 'Facture introuvable';
  end if;
  if v_status <> 'EMISE' then
    raise exception 'Seule une facture émise peut être annulée';
  end if;

  select coalesce(sum(amount_ttc * direction), 0)
    into v_paid
  from public.sal_invoice_payments
  where invoice_id = p_invoice_id;

  if v_paid > 0.009 then
    raise exception 'Annulez d''abord les encaissements de cette facture';
  end if;

  update public.sal_invoices
     set status = 'ANNULEE',
         cancelled_at = now()
   where id = p_invoice_id;

  insert into public.sal_audit (actor, action, entity, entity_id, detail, payload)
  values (
    (select u.id from public.sys_users u where u.id = auth.uid()),
    'CANCEL',
    'sal_invoices',
    p_invoice_id,
    'Annulation facture ' || coalesce(v_number, ''),
    jsonb_build_object('number', v_number)
  );

  return jsonb_build_object('id', p_invoice_id, 'status', 'ANNULEE', 'number', v_number);
end;
$$;

revoke all on function public.sal_invoice_cancel(uuid) from public;
grant execute on function public.sal_invoice_cancel(uuid) to authenticated;

create or replace view public.v_sales_register
with (security_invoker = true)
as
with sal_paid as (
  select
    p.invoice_id,
    coalesce(sum(p.amount_ttc * p.direction), 0)::numeric(18,2) as paid_ttc,
    max(p.payment_date) filter (where p.direction = 1) as last_payment_date
  from public.sal_invoice_payments p
  group by p.invoice_id
),
contract_paid as (
  select
    p.invoice_id,
    coalesce(sum(coalesce(p.amount_ttc, p.amount_ht) * coalesce(p.direction, 1)), 0)::numeric(18,2) as paid_ttc,
    max(p.payment_date) filter (where coalesce(p.direction, 1) = 1) as last_payment_date
  from public.contract_payments p
  where p.invoice_id is not null
  group by p.invoice_id
)
select
  'SAL'::text as source,
  i.id,
  i.number as invoice_number,
  i.issue_date,
  i.doc_kind,
  i.status::text as status,
  i.client_id,
  i.client_name,
  i.contract_id,
  i.contract_ref,
  i.period_label,
  i.expected_bank_label,
  i.total_ht,
  i.total_tva,
  i.retention_amount,
  i.stamp_amount,
  i.net_payable,
  coalesce(sp.paid_ttc, 0)::numeric(18,2) as paid_ttc,
  case
    when i.status = 'ANNULEE' then 0::numeric(18,2)
    else greatest(i.net_payable - coalesce(sp.paid_ttc, 0), 0)::numeric(18,2)
  end as due_ttc,
  sp.last_payment_date,
  i.exo_attestation_no,
  i.fiscal_year,
  i.created_at
from public.sal_invoices i
left join sal_paid sp on sp.invoice_id = i.id

union all

select
  'CONTRACT'::text as source,
  ci.id,
  ci.invoice_number,
  ci.invoice_date as issue_date,
  coalesce(
    case
      when st.code = 'P_POSE' then 'P'
      when st.code = 'F_FOURNITURE' then 'F'
      when st.code = 'FP_FOURNITURE_POSE' then 'FP'
      else null
    end,
    'P'
  ) as doc_kind,
  ci.status::text as status,
  c.client_id,
  coalesce(nullif(trim(cl.nom_fr), ''), nullif(trim(c.client_name), ''), '—') as client_name,
  ci.contract_id,
  c.contract_number as contract_ref,
  null::text as period_label,
  null::text as expected_bank_label,
  ci.total_ht,
  ci.tva_amount as total_tva,
  ci.retention_amount,
  ci.stamp_amount,
  ci.net_payable,
  coalesce(cp.paid_ttc, 0)::numeric(18,2) as paid_ttc,
  greatest(ci.net_payable - coalesce(cp.paid_ttc, 0), 0)::numeric(18,2) as due_ttc,
  cp.last_payment_date,
  ci.exemption_certificate_number as exo_attestation_no,
  extract(year from ci.invoice_date)::integer as fiscal_year,
  ci.created_at
from public.contract_invoices ci
join public.ref_contracts c on c.id = ci.contract_id
left join public.ref_clients cl on cl.id = c.client_id
left join public.ref_situation_types st on st.id = ci.situation_type_id
left join contract_paid cp on cp.invoice_id = ci.id
where ci.status = 'EMISE';

grant select on public.v_sales_register to authenticated;

commit;
