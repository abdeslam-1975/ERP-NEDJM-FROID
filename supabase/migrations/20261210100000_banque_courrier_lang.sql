-- Courrier banque : langue du document (ar | fr).

begin;

alter table public.fin_bank_courriers
  add column if not exists lang text not null default 'fr';

alter table public.fin_bank_courriers
  drop constraint if exists fin_bank_courriers_lang_chk;

alter table public.fin_bank_courriers
  add constraint fin_bank_courriers_lang_chk
  check (lang in ('ar', 'fr'));

commit;
