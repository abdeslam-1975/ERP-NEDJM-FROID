-- Règlement intérieur déposé par l'établissement, et instructions ajoutées pour les membres.
-- Un nouveau fichier remplace le précédent sans l'effacer. Une instruction se retire, elle ne s'édite pas.

begin;

create table if not exists public.hr_charter_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('reglement', 'instruction')),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  body text,
  storage_path text,
  file_name text,
  mime_type text,
  size_bytes bigint,
  sha256 text,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REPLACED', 'WITHDRAWN')),
  created_by uuid not null default auth.uid() references public.sys_users(id),
  created_at timestamptz not null default now(),
  constraint hr_charter_items_shape_chk check (
    (kind = 'instruction' and status <> 'REPLACED'
      and storage_path is null and body is not null and char_length(btrim(body)) between 3 and 2000)
    or (kind = 'reglement' and status <> 'WITHDRAWN' and body is null
      and storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
      and file_name is not null and char_length(file_name) between 1 and 200
      and mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
      and size_bytes > 0 and size_bytes <= 26214400
      and sha256 ~ '^[0-9a-f]{64}$')
  )
);

create unique index if not exists hr_charter_items_one_reglement
  on public.hr_charter_items (kind) where kind = 'reglement' and status = 'ACTIVE';

create or replace function public.hr_charter_item_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Règlement ou instruction : suppression interdite.' using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'Règlement ou instruction : le contenu ne se modifie pas.' using errcode = 'check_violation';
  end if;
  if old.status <> 'ACTIVE' then
    raise exception 'Enregistrement déjà clos.' using errcode = 'check_violation';
  end if;
  if new.status not in ('REPLACED', 'WITHDRAWN') then
    raise exception 'Statut de clôture invalide.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_hr_charter_item_guard on public.hr_charter_items;
create trigger trg_hr_charter_item_guard
  before update or delete on public.hr_charter_items
  for each row execute function public.hr_charter_item_guard();

drop trigger if exists trg_hr_charter_items_audit on public.hr_charter_items;
create trigger trg_hr_charter_items_audit
  after insert or update or delete on public.hr_charter_items
  for each row execute function public.sys_audit_row_change();

alter table public.hr_charter_items enable row level security;
revoke all on public.hr_charter_items from anon, authenticated;

create or replace function public.hr_charter_can_write()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.erp_has_perm('legal_documents', 'create'::public.rbac_action, null);
$$;

create or replace function public.hr_charter_session(p_write boolean)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.sys_user_is_active(v_uid) then
    raise exception 'Session requise.' using errcode = 'insufficient_privilege';
  end if;
  if p_write and not public.hr_charter_can_write() then
    raise exception 'Dépôt du règlement intérieur non autorisé.' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

create or replace function public.hr_charter_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.hr_charter_session(false);
  return jsonb_build_object(
    'reglement', (
      select jsonb_build_object(
        'id', id,
        'file_name', file_name,
        'mime_type', mime_type,
        'size_bytes', size_bytes,
        'created_at', created_at
      )
      from public.hr_charter_items
      where kind = 'reglement' and status = 'ACTIVE'
    ),
    'instructions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'title', title, 'body', body, 'created_at', created_at
      ) order by created_at)
      from public.hr_charter_items
      where kind = 'instruction' and status = 'ACTIVE'
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.hr_charter_register_reglement(
  p_path text, p_name text, p_mime text, p_size bigint, p_sha256 text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  perform public.hr_charter_session(true);
  update public.hr_charter_items set status = 'REPLACED'
  where kind = 'reglement' and status = 'ACTIVE';
  insert into public.hr_charter_items (
    id, kind, title, storage_path, file_name, mime_type, size_bytes, sha256, created_by
  ) values (
    v_id, 'reglement', 'Règlement intérieur', p_path, btrim(p_name), p_mime, p_size, p_sha256, auth.uid()
  );
  return v_id;
end;
$$;

create or replace function public.hr_charter_add_instruction(p_title text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  perform public.hr_charter_session(true);
  insert into public.hr_charter_items (id, kind, title, body, created_by)
  values (v_id, 'instruction', btrim(p_title), btrim(p_body), auth.uid());
  return v_id;
end;
$$;

create or replace function public.hr_charter_withdraw_instruction(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.hr_charter_session(true);
  update public.hr_charter_items set status = 'WITHDRAWN'
  where id = p_id and kind = 'instruction' and status = 'ACTIVE';
  if not found then
    raise exception 'Instruction introuvable.' using errcode = 'no_data_found';
  end if;
end;
$$;

create or replace function public.hr_charter_file_path(p_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_path text;
begin
  perform public.hr_charter_session(false);
  select storage_path into v_path
  from public.hr_charter_items
  where id = p_id and kind = 'reglement' and status = 'ACTIVE';
  if v_path is null then
    raise exception 'Règlement introuvable.' using errcode = 'no_data_found';
  end if;
  return v_path;
end;
$$;

create or replace function public.hr_charter_upload_allowed(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.hr_charter_can_write()
     and coalesce(p_name, '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
     and not exists (select 1 from public.hr_charter_items d where d.storage_path = p_name);
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('establishment-charter', 'establishment-charter', false, 26214400,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists establishment_charter_select on storage.objects;
create policy establishment_charter_select on storage.objects
  for select to authenticated
  using (bucket_id = 'establishment-charter' and public.sys_user_is_active(auth.uid()));

drop policy if exists establishment_charter_insert on storage.objects;
create policy establishment_charter_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'establishment-charter' and public.hr_charter_upload_allowed(name));

revoke all on function public.hr_charter_can_write() from public, anon;
revoke all on function public.hr_charter_session(boolean) from public, anon, authenticated;
revoke all on function public.hr_charter_upload_allowed(text) from public, anon;
grant execute on function public.hr_charter_can_write() to authenticated;
grant execute on function public.hr_charter_list() to authenticated;
grant execute on function public.hr_charter_register_reglement(text, text, text, bigint, text) to authenticated;
grant execute on function public.hr_charter_add_instruction(text, text) to authenticated;
grant execute on function public.hr_charter_withdraw_instruction(uuid) to authenticated;
grant execute on function public.hr_charter_file_path(uuid) to authenticated;
grant execute on function public.hr_charter_upload_allowed(text) to authenticated;

commit;
