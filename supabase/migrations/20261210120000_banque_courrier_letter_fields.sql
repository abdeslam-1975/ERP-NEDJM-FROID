-- Courrier banque : champs d'en-tête (lieu, destinataire, compte) + format Envoi N°.

begin;

alter table public.fin_bank_courriers
  add column if not exists place text not null default 'Hassi Messaoud',
  add column if not exists recipient_title text not null default '',
  add column if not exists recipient_org text not null default '',
  add column if not exists recipient_city text not null default '',
  add column if not exists account_ref text not null default '',
  add column if not exists salutation text not null default '';

-- Format sortant : 001/NF-B-ADM-HMD/2026 (année complète, Afrique/Alger).
create or replace function public.fin_bank_next_courrier_out_no()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_yy integer;
  v_year integer;
  v_no integer;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not (
    public.erp_has_perm('finance', 'create', null)
    or public.erp_has_perm('finance', 'update', null)
  ) then
    raise exception 'Permission denied';
  end if;

  v_year := extract(year from timezone('Africa/Algiers', now()))::integer;
  v_yy := v_year % 100;

  insert into public.fin_bank_courrier_counters (year_yy, last_no)
  values (v_yy, 1)
  on conflict (year_yy) do update
    set last_no = public.fin_bank_courrier_counters.last_no + 1
  returning last_no into v_no;

  return lpad(v_no::text, 3, '0') || '/NF-B-ADM-HMD/' || v_year::text;
end;
$$;

grant execute on function public.fin_bank_next_courrier_out_no() to authenticated;

commit;
