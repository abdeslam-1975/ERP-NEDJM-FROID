-- A collective agreement is deposited the same way as the internal regulation.
-- Nothing is invented: the register stays empty until a file is stored.

begin;

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.hr_charter_items'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.hr_charter_items drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.hr_charter_items
  add constraint hr_charter_items_kind_chk check (kind in ('reglement', 'instruction', 'convention'));

alter table public.hr_charter_items
  add constraint hr_charter_items_shape_chk check (
    (kind = 'instruction' and status <> 'REPLACED'
      and storage_path is null and body is not null and char_length(btrim(body)) between 3 and 2000)
    or (kind in ('reglement', 'convention') and status <> 'WITHDRAWN' and body is null
      and storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
      and file_name is not null and char_length(file_name) between 1 and 200
      and mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
      and size_bytes > 0 and size_bytes <= 26214400
      and sha256 ~ '^[0-9a-f]{64}$')
  );

create unique index if not exists hr_charter_items_one_convention
  on public.hr_charter_items (kind) where kind = 'convention' and status = 'ACTIVE';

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
        'id', id, 'file_name', file_name, 'mime_type', mime_type,
        'size_bytes', size_bytes, 'created_at', created_at
      )
      from public.hr_charter_items
      where kind = 'reglement' and status = 'ACTIVE'
    ),
    'convention', (
      select jsonb_build_object(
        'id', id, 'file_name', file_name, 'mime_type', mime_type,
        'size_bytes', size_bytes, 'created_at', created_at
      )
      from public.hr_charter_items
      where kind = 'convention' and status = 'ACTIVE'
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

create or replace function public.hr_charter_register_convention(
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
  where kind = 'convention' and status = 'ACTIVE';
  insert into public.hr_charter_items (
    id, kind, title, storage_path, file_name, mime_type, size_bytes, sha256, created_by
  ) values (
    v_id, 'convention', 'Convention collective', p_path, btrim(p_name), p_mime, p_size, p_sha256, auth.uid()
  );
  return v_id;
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
  where id = p_id and kind in ('reglement', 'convention') and status = 'ACTIVE';
  if v_path is null then
    raise exception 'Document introuvable.' using errcode = 'no_data_found';
  end if;
  return v_path;
end;
$$;

grant execute on function public.hr_charter_register_convention(text, text, text, bigint, text) to authenticated;

commit;

notify pgrst, 'reload schema';
