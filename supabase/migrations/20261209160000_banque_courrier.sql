-- Banque correspondance : courriers sortants (رقم الصادر) + entrants (scan).

begin;

create table if not exists public.fin_bank_courrier_counters (
  year_yy integer primary key check (year_yy >= 0 and year_yy <= 99),
  last_no integer not null default 0 check (last_no >= 0)
);

create table if not exists public.fin_bank_courriers (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('OUT', 'IN')),
  account_id uuid references public.fin_accounts(id) on delete set null,
  ref_no text,
  doc_date date not null default (timezone('Africa/Algiers', now()))::date,
  subject text not null default '',
  body_text text not null default '',
  scan_url text,
  scan_name text not null default '',
  status text not null default 'DRAFT'
    check (status in ('DRAFT', 'SENT', 'RECEIVED', 'ARCHIVED')),
  created_by uuid references public.sys_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_bank_courriers_out_ref_chk check (
    direction <> 'OUT' or ref_no is null or length(trim(ref_no)) > 0
  ),
  constraint fin_bank_courriers_in_scan_chk check (
    direction <> 'IN' or status = 'DRAFT' or (scan_url is not null and length(trim(scan_url)) > 0)
  )
);

create unique index if not exists fin_bank_courriers_out_ref_uniq
  on public.fin_bank_courriers (ref_no)
  where direction = 'OUT' and ref_no is not null;

create index if not exists fin_bank_courriers_dir_date_idx
  on public.fin_bank_courriers (direction, doc_date desc, created_at desc);

create index if not exists fin_bank_courriers_account_idx
  on public.fin_bank_courriers (account_id);

alter table public.fin_bank_courrier_counters enable row level security;
alter table public.fin_bank_courriers enable row level security;

drop policy if exists fin_bank_courrier_counters_admin on public.fin_bank_courrier_counters;
create policy fin_bank_courrier_counters_admin on public.fin_bank_courrier_counters
  for all to authenticated
  using (public.erp_has_perm('finance', 'update', null))
  with check (public.erp_has_perm('finance', 'update', null));

drop policy if exists fin_bank_courriers_read on public.fin_bank_courriers;
create policy fin_bank_courriers_read on public.fin_bank_courriers
  for select to authenticated
  using (public.erp_has_perm('finance', 'read', null));

drop policy if exists fin_bank_courriers_write on public.fin_bank_courriers;
create policy fin_bank_courriers_write on public.fin_bank_courriers
  for all to authenticated
  using (public.erp_has_perm('finance', 'create', null) or public.erp_has_perm('finance', 'update', null))
  with check (public.erp_has_perm('finance', 'create', null) or public.erp_has_perm('finance', 'update', null));

grant select, insert, update, delete on public.fin_bank_courriers to authenticated;
grant select, insert, update on public.fin_bank_courrier_counters to authenticated;

-- Next outgoing number: 0001/26 (Africa/Algiers year).
create or replace function public.fin_bank_next_courrier_out_no()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_yy integer;
  v_no integer;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not (
    public.erp_has_perm('finance', 'create', null)
    or public.erp_has_perm('finance', 'update', null)
  ) then
    raise exception 'Permission denied';
  end if;

  v_yy := (
    extract(year from timezone('Africa/Algiers', now()))::integer % 100
  );

  insert into public.fin_bank_courrier_counters (year_yy, last_no)
  values (v_yy, 1)
  on conflict (year_yy) do update
    set last_no = public.fin_bank_courrier_counters.last_no + 1
  returning last_no into v_no;

  return lpad(v_no::text, 4, '0') || '/' || lpad(v_yy::text, 2, '0');
end;
$$;

grant execute on function public.fin_bank_next_courrier_out_no() to authenticated;

commit;
