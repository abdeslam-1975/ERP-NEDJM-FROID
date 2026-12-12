-- Registre صادر ووارد de la Finance : banque et ventes, archives, numéros et tags séparés.

begin;

alter table public.fin_bank_courriers
  add column if not exists source text not null default 'BANQUE',
  add column if not exists client_id uuid references public.ref_clients(id) on delete set null,
  add column if not exists affectation text not null default '',
  add column if not exists tag text not null default '';

alter table public.fin_bank_courriers
  drop constraint if exists fin_bank_courriers_source_chk;
alter table public.fin_bank_courriers
  add constraint fin_bank_courriers_source_chk check (source in ('BANQUE', 'VENTES'));

create index if not exists fin_bank_courriers_source_idx
  on public.fin_bank_courriers (source, direction, doc_date desc);

create index if not exists fin_bank_courriers_client_idx
  on public.fin_bank_courriers (client_id)
  where client_id is not null;

create index if not exists fin_bank_courriers_affectation_idx
  on public.fin_bank_courriers (affectation);

create table if not exists public.fin_bank_courrier_in_counters (
  year_yy integer primary key check (year_yy >= 0 and year_yy <= 99),
  last_no integer not null default 0 check (last_no >= 0)
);

alter table public.fin_bank_courrier_in_counters enable row level security;

create table if not exists public.fin_courrier_tags (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('OUT', 'IN')),
  label text not null,
  sort_order integer not null default 0,
  active boolean not null default true,
  constraint fin_courrier_tags_label_len check (char_length(trim(label)) between 1 and 80),
  constraint fin_courrier_tags_uniq unique (direction, label)
);

alter table public.fin_courrier_tags enable row level security;

insert into public.fin_courrier_tags (direction, label, sort_order)
values
  ('OUT', 'Banque', 10),
  ('OUT', 'Client', 20),
  ('OUT', 'Administration', 30),
  ('OUT', 'Relance', 40),
  ('IN', 'Banque', 10),
  ('IN', 'Client', 20),
  ('IN', 'Administration', 30),
  ('IN', 'Avis', 40)
on conflict (direction, label) do nothing;

create or replace function public.fin_courrier_can_read()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.erp_has_perm('finance', 'read'::public.rbac_action, null)
    or public.erp_has_perm('ventes', 'read'::public.rbac_action, null);
$$;

create or replace function public.fin_courrier_can_write()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.erp_has_perm('finance', 'create'::public.rbac_action, null)
    or public.erp_has_perm('finance', 'update'::public.rbac_action, null)
    or public.erp_has_perm('ventes', 'create'::public.rbac_action, null)
    or public.erp_has_perm('ventes', 'update'::public.rbac_action, null);
$$;

drop policy if exists ref_clients_courrier_read on public.ref_clients;
create policy ref_clients_courrier_read on public.ref_clients
  for select to authenticated
  using (public.fin_courrier_can_read());

drop policy if exists fin_accounts_courrier_read on public.fin_accounts;
create policy fin_accounts_courrier_read on public.fin_accounts
  for select to authenticated
  using (public.fin_courrier_can_read());

drop policy if exists fin_bank_lists_courrier_read on public.fin_bank_lists;
create policy fin_bank_lists_courrier_read on public.fin_bank_lists
  for select to authenticated
  using (public.fin_courrier_can_read());

grant execute on function public.fin_courrier_can_read() to authenticated;
grant execute on function public.fin_courrier_can_write() to authenticated;

drop policy if exists fin_bank_courrier_counters_admin on public.fin_bank_courrier_counters;
create policy fin_bank_courrier_counters_admin on public.fin_bank_courrier_counters
  for all to authenticated
  using (public.fin_courrier_can_write())
  with check (public.fin_courrier_can_write());

drop policy if exists fin_bank_courrier_in_counters_admin on public.fin_bank_courrier_in_counters;
create policy fin_bank_courrier_in_counters_admin on public.fin_bank_courrier_in_counters
  for all to authenticated
  using (public.fin_courrier_can_write())
  with check (public.fin_courrier_can_write());

drop policy if exists fin_bank_courriers_read on public.fin_bank_courriers;
create policy fin_bank_courriers_read on public.fin_bank_courriers
  for select to authenticated
  using (public.fin_courrier_can_read());

drop policy if exists fin_bank_courriers_write on public.fin_bank_courriers;
create policy fin_bank_courriers_write on public.fin_bank_courriers
  for all to authenticated
  using (public.fin_courrier_can_write())
  with check (public.fin_courrier_can_write());

drop policy if exists fin_courrier_tags_read on public.fin_courrier_tags;
create policy fin_courrier_tags_read on public.fin_courrier_tags
  for select to authenticated
  using (public.fin_courrier_can_read());

drop policy if exists fin_courrier_tags_write on public.fin_courrier_tags;
create policy fin_courrier_tags_write on public.fin_courrier_tags
  for all to authenticated
  using (public.fin_courrier_can_write())
  with check (public.fin_courrier_can_write());

grant select, insert, update, delete on public.fin_courrier_tags to authenticated;
grant select, insert, update on public.fin_bank_courrier_in_counters to authenticated;
grant select, insert, update on public.fin_bank_courrier_counters to authenticated;

create or replace function public.fin_bank_next_courrier_out_no()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_year integer;
  v_yy integer;
  v_no integer;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.fin_courrier_can_write() then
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

create or replace function public.fin_bank_next_courrier_in_no()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_year integer;
  v_yy integer;
  v_no integer;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.fin_courrier_can_write() then
    raise exception 'Permission denied';
  end if;

  v_year := extract(year from timezone('Africa/Algiers', now()))::integer;
  v_yy := v_year % 100;

  insert into public.fin_bank_courrier_in_counters (year_yy, last_no)
  values (v_yy, 1)
  on conflict (year_yy) do update
    set last_no = public.fin_bank_courrier_in_counters.last_no + 1
  returning last_no into v_no;

  return lpad(v_no::text, 3, '0') || '/NF-IN-ADM-HMD/' || v_year::text;
end;
$$;

grant execute on function public.fin_bank_next_courrier_out_no() to authenticated;
grant execute on function public.fin_bank_next_courrier_in_no() to authenticated;

create unique index if not exists fin_bank_courriers_in_ref_uniq
  on public.fin_bank_courriers (ref_no)
  where direction = 'IN' and ref_no is not null;

drop policy if exists banque_docs_courrier_select on storage.objects;
create policy banque_docs_courrier_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'banque-docs'
    and name like 'courrier/%'
    and public.fin_courrier_can_read()
  );

drop policy if exists banque_docs_courrier_insert on storage.objects;
create policy banque_docs_courrier_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'banque-docs'
    and name like 'courrier/%'
    and public.fin_courrier_can_write()
  );

insert into public.sys_ui_catalog_seen (item_key)
values ('nav.finance_courrier')
on conflict (item_key) do nothing;

insert into public.sys_ui_role_hidden (role_id, item_key)
select h.role_id, 'nav.finance_courrier'
from public.sys_ui_role_hidden h
where h.item_key = 'nav.finance'
  and exists (
    select 1 from public.sys_ui_role_hidden v
    where v.role_id = h.role_id and v.item_key = 'nav.ventes'
  )
on conflict (role_id, item_key) do nothing;

update public.sys_ui_user_access
set allowed = allowed || array['nav.finance_courrier']::text[]
where ('nav.finance' = any(allowed) or 'nav.ventes' = any(allowed))
  and not ('nav.finance_courrier' = any(allowed));

commit;
