-- Courrier administratif : registre entrant / sortant, distinct des documents employé.

begin;

create table if not exists public.hr_mail (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('IN', 'OUT')),
  number text not null,
  registered_on date not null,
  document_on date not null,
  party text not null,
  party_key text not null,
  their_ref text,
  subject text not null,
  kind text not null check (kind in ('REQUEST', 'NOTICE', 'SUMMONS', 'REPLY', 'COMPLAINT', 'OTHER')),
  employee_id uuid references public.hr_employees(id) on delete restrict,
  client_id uuid references public.ref_clients(id) on delete restrict,
  confidential boolean not null default false,
  reply_to uuid references public.hr_mail(id) on delete restrict,
  status text not null default 'REGISTERED' check (status in ('REGISTERED', 'WAITING', 'REPLIED', 'ARCHIVED')),
  storage_path text,
  file_name text,
  notes text,
  created_by uuid references public.sys_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hr_mail_number_uidx unique (number),
  constraint hr_mail_number_fmt check (number ~ '^[ES]/[0-9]{6}/[0-9]{2}$'),
  constraint hr_mail_party_len check (char_length(party) between 2 and 200),
  constraint hr_mail_party_key check (party_key in ('tax', 'cnas', 'cacobatph', 'inspection', 'medicine', 'employees', 'other')),
  constraint hr_mail_subject_len check (char_length(subject) between 4 and 300)
);

comment on table public.hr_mail is
  'Courrier administratif entrant (E/nnnnnn/yy) et sortant (S/nnnnnn/yy). Le numéro n''est jamais réutilisé.';

create index if not exists hr_mail_registered_idx on public.hr_mail (registered_on desc, number desc);
create index if not exists hr_mail_party_idx on public.hr_mail (party_key, direction, registered_on desc);
create index if not exists hr_mail_employee_idx on public.hr_mail (employee_id) where employee_id is not null;
create index if not exists hr_mail_reply_idx on public.hr_mail (reply_to) where reply_to is not null;

create or replace function public.hr_next_mail_number(p_direction text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  yy text := to_char((now() at time zone 'Africa/Algiers'), 'YY');
  prefix text;
  max_n integer := 0;
begin
  if p_direction = 'IN' then
    prefix := 'E';
  elsif p_direction = 'OUT' then
    prefix := 'S';
  else
    raise exception 'Sens de courrier inconnu.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtext('hr_next_mail_number:' || prefix || ':' || yy));
  select coalesce(max(split_part(number, '/', 2)::integer), 0)
    into max_n
  from public.hr_mail
  where number ~ ('^' || prefix || '/[0-9]+/' || yy || '$');
  return prefix || '/' || lpad((max_n + 1)::text, 6, '0') || '/' || yy;
end;
$$;

revoke all on function public.hr_next_mail_number(text) from public;
revoke all on function public.hr_next_mail_number(text) from authenticated;

create or replace function public.hr_mail_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if not public.erp_has_perm('hr_mail', 'create', null) then
      raise exception 'Enregistrement du courrier non autorisé.' using errcode = 'insufficient_privilege';
    end if;
    if new.reply_to is not null and new.reply_to = new.id then
      raise exception 'Un courrier ne répond pas à lui-même.' using errcode = 'check_violation';
    end if;
    new.number := public.hr_next_mail_number(new.direction);
  else
    if new.number is distinct from old.number or new.direction is distinct from old.direction then
      raise exception 'Le numéro et le sens du courrier ne changent pas.' using errcode = 'check_violation';
    end if;
    if new.reply_to is not null and new.reply_to = new.id then
      raise exception 'Un courrier ne répond pas à lui-même.' using errcode = 'check_violation';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_hr_mail_guard on public.hr_mail;
create trigger trg_hr_mail_guard
  before insert or update on public.hr_mail
  for each row execute function public.hr_mail_guard();

drop trigger if exists trg_hr_mail_audit on public.hr_mail;
create trigger trg_hr_mail_audit
  after insert or update or delete on public.hr_mail
  for each row execute function public.sys_audit_row_change();

alter table public.hr_mail enable row level security;

drop policy if exists hr_mail_read on public.hr_mail;
create policy hr_mail_read on public.hr_mail
  for select to authenticated
  using (
    public.erp_has_perm('hr_mail', 'read', null)
    and (
      not confidential
      or public.erp_has_perm('hr_mail_secret', 'read', null)
    )
  );

drop policy if exists hr_mail_insert on public.hr_mail;
create policy hr_mail_insert on public.hr_mail
  for insert to authenticated
  with check (
    public.erp_has_perm('hr_mail', 'create', null)
    and (
      not confidential
      or public.erp_has_perm('hr_mail_secret', 'read', null)
    )
  );

drop policy if exists hr_mail_update on public.hr_mail;
create policy hr_mail_update on public.hr_mail
  for update to authenticated
  using (public.erp_has_perm('hr_mail', 'update', null))
  with check (
    public.erp_has_perm('hr_mail', 'update', null)
    and (
      not confidential
      or public.erp_has_perm('hr_mail_secret', 'read', null)
    )
  );

drop policy if exists hr_mail_delete on public.hr_mail;
create policy hr_mail_delete on public.hr_mail
  for delete to authenticated
  using (public.erp_has_perm('hr_mail', 'delete', null));

grant select, insert, update, delete on public.hr_mail to authenticated;

insert into public.sys_screens (code, path, module, label_fr, label_ar, sort_order)
values
  ('hr_mail', '/rh/courrier', 'rh', 'Courrier', 'البريد الإداري', 223),
  ('hr_mail_secret', '/rh/courrier', 'rh', 'Courrier confidentiel', 'البريد السري', 224)
on conflict (code) do update set
  path = excluded.path,
  label_fr = excluded.label_fr,
  label_ar = excluded.label_ar;

insert into public.sys_permissions (role_id, screen_id, can_create, can_read, can_update, can_delete, can_print, can_export)
select p.role_id, s.id, p.can_create, p.can_read, p.can_update, false, p.can_print, p.can_export
from public.sys_permissions p
join public.sys_screens src on src.id = p.screen_id and src.code = 'hr_documents'
cross join public.sys_screens s
where s.code = 'hr_mail'
on conflict (role_id, screen_id) do nothing;

-- Pièces du courrier seulement : le reste du seau hr-docs reste sur ses droits actuels.
drop policy if exists hr_docs_select on storage.objects;
create policy hr_docs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'hr-docs'
    and (
      public.erp_has_perm('hr_documents', 'read', null)
      or public.erp_has_perm('employees', 'update', null)
      or (name like 'courrier/%' and public.erp_has_perm('hr_mail', 'read', null))
      or (name like 'courrier-secret/%' and public.erp_has_perm('hr_mail_secret', 'read', null))
    )
  );

drop policy if exists hr_docs_insert on storage.objects;
create policy hr_docs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'hr-docs'
    and (
      public.erp_has_perm('hr_documents', 'update', null)
      or public.erp_has_perm('employees', 'update', null)
      or public.erp_has_perm('hr_candidates', 'update', null)
      or (name like 'courrier/%' and public.erp_has_perm('hr_mail', 'update', null))
      or (name like 'courrier-secret/%' and public.erp_has_perm('hr_mail', 'update', null) and public.erp_has_perm('hr_mail_secret', 'read', null))
    )
  );

drop policy if exists hr_docs_update on storage.objects;
create policy hr_docs_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'hr-docs'
    and (
      public.erp_has_perm('hr_documents', 'update', null)
      or public.erp_has_perm('employees', 'update', null)
      or public.erp_has_perm('hr_candidates', 'update', null)
      or (name like 'courrier/%' and public.erp_has_perm('hr_mail', 'update', null))
      or (name like 'courrier-secret/%' and public.erp_has_perm('hr_mail', 'update', null) and public.erp_has_perm('hr_mail_secret', 'read', null))
    )
  );

drop policy if exists hr_docs_delete on storage.objects;
create policy hr_docs_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'hr-docs'
    and (
      public.erp_has_perm('hr_documents', 'update', null)
      or public.erp_has_perm('employees', 'update', null)
      or public.erp_has_perm('hr_candidates', 'update', null)
      or (name like 'courrier/%' and public.erp_has_perm('hr_mail', 'update', null))
      or (name like 'courrier-secret/%' and public.erp_has_perm('hr_mail', 'update', null) and public.erp_has_perm('hr_mail_secret', 'read', null))
    )
  );

commit;
