-- Messagerie interne : conversations privées entre deux comptes, pièces jointes et accusés de lecture.

begin;

create table if not exists public.hr_dm_threads (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.sys_users(id) on delete restrict,
  user_high uuid not null references public.sys_users(id) on delete restrict,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  constraint hr_dm_threads_pair unique (user_low, user_high),
  constraint hr_dm_threads_order check (user_low < user_high)
);

create index if not exists hr_dm_threads_low_idx on public.hr_dm_threads (user_low, last_message_at desc);
create index if not exists hr_dm_threads_high_idx on public.hr_dm_threads (user_high, last_message_at desc);

create table if not exists public.hr_dm_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.hr_dm_threads(id) on delete restrict,
  sender_id uuid not null references public.sys_users(id) on delete restrict,
  body text not null default '',
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz,
  attachment_path text,
  attachment_name text,
  attachment_mime text,
  attachment_size bigint,
  constraint hr_dm_messages_body_len check (char_length(body) <= 4000),
  constraint hr_dm_messages_content check (
    char_length(trim(body)) > 0 or attachment_path is not null
  ),
  constraint hr_dm_messages_attach check (
    (attachment_path is null and attachment_name is null and attachment_mime is null and attachment_size is null)
    or (
      attachment_path is not null
      and attachment_name is not null
      and attachment_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif')
      and attachment_size between 1 and 10485760
    )
  )
);

create index if not exists hr_dm_messages_thread_idx on public.hr_dm_messages (thread_id, created_at desc, id desc);
create index if not exists hr_dm_messages_unread_idx on public.hr_dm_messages (thread_id, sender_id) where read_at is null;

comment on table public.hr_dm_threads is
  'Conversation privée entre deux comptes. user_low < user_high, une seule conversation par paire.';
comment on table public.hr_dm_messages is
  'Messages conservés. Statut : envoyé (delivered_at nul), remis, lu. Aucune suppression.';

create or replace function public.hr_dm_is_member(p_thread uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.hr_dm_threads t
    where t.id = p_thread
      and auth.uid() in (t.user_low, t.user_high)
  );
$$;

create or replace function public.hr_dm_caller_active()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.sys_users u
    where u.id = auth.uid() and u.status = 'ACTIVE'
  );
$$;

create or replace function public.hr_dm_messages_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Les messages de la messagerie sont conservés.' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
      or new.thread_id is distinct from old.thread_id
      or new.sender_id is distinct from old.sender_id
      or new.body is distinct from old.body
      or new.created_at is distinct from old.created_at
      or new.attachment_path is distinct from old.attachment_path
      or new.attachment_name is distinct from old.attachment_name
      or new.attachment_mime is distinct from old.attachment_mime
      or new.attachment_size is distinct from old.attachment_size
    then
      raise exception 'Le contenu d''un message ne change pas.' using errcode = 'check_violation';
    end if;
    if old.delivered_at is not null and new.delivered_at is distinct from old.delivered_at then
      raise exception 'L''accusé de remise ne change plus.' using errcode = 'check_violation';
    end if;
    if old.read_at is not null and new.read_at is distinct from old.read_at then
      raise exception 'L''accusé de lecture ne change plus.' using errcode = 'check_violation';
    end if;
    if new.read_at is not null and new.delivered_at is null then
      new.delivered_at := new.read_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_hr_dm_messages_guard on public.hr_dm_messages;
create trigger trg_hr_dm_messages_guard
  before update or delete on public.hr_dm_messages
  for each row execute function public.hr_dm_messages_guard();

create or replace function public.hr_dm_threads_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Les conversations sont conservées.' using errcode = 'check_violation';
  end if;
  if new.user_low is distinct from old.user_low or new.user_high is distinct from old.user_high then
    raise exception 'Les participants d''une conversation ne changent pas.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_hr_dm_threads_guard on public.hr_dm_threads;
create trigger trg_hr_dm_threads_guard
  before update or delete on public.hr_dm_threads
  for each row execute function public.hr_dm_threads_guard();

-- Journal sans le texte ni le nom du fichier : l'historique reste dans la conversation.
create or replace function public.hr_dm_audit_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_new jsonb;
begin
  if tg_table_name = 'hr_dm_messages' then
    v_new := jsonb_build_object(
      'id', new.id,
      'thread_id', new.thread_id,
      'sender_id', new.sender_id,
      'has_attachment', new.attachment_path is not null,
      'created_at', new.created_at
    );
  else
    v_new := jsonb_build_object(
      'id', new.id,
      'user_low', new.user_low,
      'user_high', new.user_high,
      'created_at', new.created_at
    );
  end if;
  perform public.sys_audit_write(
    auth.uid(),
    'CREATE',
    tg_table_name,
    new.id::text,
    null,
    v_new,
    null, null, null
  );
  return new;
end;
$$;

drop trigger if exists trg_hr_dm_messages_audit on public.hr_dm_messages;
create trigger trg_hr_dm_messages_audit
  after insert on public.hr_dm_messages
  for each row execute function public.hr_dm_audit_insert();

drop trigger if exists trg_hr_dm_threads_audit on public.hr_dm_threads;
create trigger trg_hr_dm_threads_audit
  after insert on public.hr_dm_threads
  for each row execute function public.hr_dm_audit_insert();

create or replace function public.hr_dm_touch_thread()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.hr_dm_threads set last_message_at = new.created_at where id = new.thread_id;
  return new;
end;
$$;

drop trigger if exists trg_hr_dm_touch_thread on public.hr_dm_messages;
create trigger trg_hr_dm_touch_thread
  after insert on public.hr_dm_messages
  for each row execute function public.hr_dm_touch_thread();

alter table public.hr_dm_threads enable row level security;
alter table public.hr_dm_messages enable row level security;

drop policy if exists hr_dm_threads_read on public.hr_dm_threads;
create policy hr_dm_threads_read on public.hr_dm_threads
  for select to authenticated
  using (auth.uid() in (user_low, user_high));

drop policy if exists hr_dm_messages_read on public.hr_dm_messages;
create policy hr_dm_messages_read on public.hr_dm_messages
  for select to authenticated
  using (public.hr_dm_is_member(thread_id));

revoke all on public.hr_dm_threads from authenticated, anon, public;
revoke all on public.hr_dm_messages from authenticated, anon, public;
grant select on public.hr_dm_threads to authenticated;
grant select on public.hr_dm_messages to authenticated;

create or replace function public.hr_dm_role_label(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select r.label_fr
      from public.sys_user_site_roles a
      join public.sys_roles r on r.id = a.role_id
      where a.user_id = p_user
      order by (a.site_id is null) desc, r.hierarchy_level desc
      limit 1
    ),
    'Compte'
  );
$$;

create or replace function public.hr_dm_directory()
returns table (id uuid, full_name text, role_label text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.hr_dm_caller_active() then
    raise exception 'Compte inactif.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select u.id, u.full_name, public.hr_dm_role_label(u.id)
    from public.sys_users u
    where u.status = 'ACTIVE' and u.id <> auth.uid()
    order by u.full_name, u.id;
end;
$$;

create or replace function public.hr_dm_ack_delivered()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Non authentifié.' using errcode = 'insufficient_privilege';
  end if;
  update public.hr_dm_messages m
  set delivered_at = now()
  from public.hr_dm_threads t
  where m.thread_id = t.id
    and auth.uid() in (t.user_low, t.user_high)
    and m.sender_id <> auth.uid()
    and m.delivered_at is null;
end;
$$;

create or replace function public.hr_dm_mark_read(p_thread uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.hr_dm_is_member(p_thread) then
    raise exception 'Conversation introuvable.' using errcode = 'insufficient_privilege';
  end if;
  update public.hr_dm_messages m
  set delivered_at = coalesce(m.delivered_at, now()),
      read_at = now()
  where m.thread_id = p_thread
    and m.sender_id <> auth.uid()
    and m.read_at is null;
end;
$$;

create or replace function public.hr_dm_open(p_peer uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_low uuid;
  v_high uuid;
begin
  if not public.hr_dm_caller_active() then
    raise exception 'Compte inactif.' using errcode = 'insufficient_privilege';
  end if;
  if p_peer is null or p_peer = auth.uid() then
    raise exception 'Choisissez un autre compte.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.sys_users u where u.id = p_peer and u.status = 'ACTIVE') then
    raise exception 'Ce compte n''est pas disponible.' using errcode = 'check_violation';
  end if;
  if auth.uid() < p_peer then
    v_low := auth.uid();
    v_high := p_peer;
  else
    v_low := p_peer;
    v_high := auth.uid();
  end if;
  insert into public.hr_dm_threads (user_low, user_high)
  values (v_low, v_high)
  on conflict (user_low, user_high) do update set last_message_at = public.hr_dm_threads.last_message_at
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.hr_dm_list_threads()
returns table (
  id uuid,
  peer_id uuid,
  peer_name text,
  peer_role text,
  peer_active boolean,
  last_body text,
  last_at timestamptz,
  last_sender uuid,
  last_delivered_at timestamptz,
  last_read_at timestamptz,
  last_has_file boolean,
  unread integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Non authentifié.' using errcode = 'insufficient_privilege';
  end if;
  perform public.hr_dm_ack_delivered();
  return query
    select
      t.id,
      case when t.user_low = auth.uid() then t.user_high else t.user_low end,
      coalesce(u.full_name, 'Compte'),
      public.hr_dm_role_label(u.id),
      u.status = 'ACTIVE',
      lm.body,
      lm.created_at,
      lm.sender_id,
      lm.delivered_at,
      lm.read_at,
      lm.attachment_path is not null,
      (
        select count(*)::integer
        from public.hr_dm_messages x
        where x.thread_id = t.id
          and x.sender_id <> auth.uid()
          and x.read_at is null
      )
    from public.hr_dm_threads t
    join public.sys_users u
      on u.id = case when t.user_low = auth.uid() then t.user_high else t.user_low end
    left join lateral (
      select m.body, m.created_at, m.sender_id, m.delivered_at, m.read_at, m.attachment_path
      from public.hr_dm_messages m
      where m.thread_id = t.id
      order by m.created_at desc, m.id desc
      limit 1
    ) lm on true
    where auth.uid() in (t.user_low, t.user_high)
    order by coalesce(lm.created_at, t.created_at) desc;
end;
$$;

create or replace function public.hr_dm_list_messages(
  p_thread uuid,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 80
)
returns table (
  id uuid,
  thread_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  attachment_name text,
  attachment_mime text,
  attachment_size bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 80), 200));
begin
  if not public.hr_dm_is_member(p_thread) then
    raise exception 'Conversation introuvable.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select q.id, q.thread_id, q.sender_id, q.body, q.created_at, q.delivered_at, q.read_at,
           q.attachment_name, q.attachment_mime, q.attachment_size
    from (
      select m.*
      from public.hr_dm_messages m
      where m.thread_id = p_thread
        and (
          p_before is null
          or m.created_at < p_before
          or (m.created_at = p_before and p_before_id is not null and m.id < p_before_id)
        )
      order by m.created_at desc, m.id desc
      limit v_limit
    ) q
    order by q.created_at, q.id;
end;
$$;

create or replace function public.hr_dm_send(
  p_id uuid,
  p_thread uuid,
  p_body text,
  p_path text,
  p_name text,
  p_mime text,
  p_size bigint
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_body text := trim(coalesce(p_body, ''));
  v_peer uuid;
  v_ext text;
begin
  if not public.hr_dm_caller_active() then
    raise exception 'Compte inactif.' using errcode = 'insufficient_privilege';
  end if;
  if not public.hr_dm_is_member(p_thread) then
    raise exception 'Conversation introuvable.' using errcode = 'insufficient_privilege';
  end if;
  select case when t.user_low = auth.uid() then t.user_high else t.user_low end
    into v_peer
  from public.hr_dm_threads t
  where t.id = p_thread;
  if not exists (select 1 from public.sys_users u where u.id = v_peer and u.status = 'ACTIVE') then
    raise exception 'Ce compte n''est plus actif. L''historique reste consultable.' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 4000 then
    raise exception 'Message trop long (4000 caractères).' using errcode = 'check_violation';
  end if;
  if p_id is null then
    raise exception 'Message invalide.' using errcode = 'check_violation';
  end if;
  if p_path is null and char_length(v_body) = 0 then
    raise exception 'Écrivez un message ou joignez un fichier.' using errcode = 'check_violation';
  end if;
  if p_path is not null then
    if p_mime = 'application/pdf' then v_ext := 'pdf';
    elsif p_mime = 'image/png' then v_ext := 'png';
    elsif p_mime = 'image/webp' then v_ext := 'webp';
    elsif p_mime = 'image/gif' then v_ext := 'gif';
    elsif p_mime = 'image/jpeg' then v_ext := 'jpg';
    else
      raise exception 'Formats acceptés : PDF, JPG, PNG, WEBP, GIF.' using errcode = 'check_violation';
    end if;
    if p_path <> (p_thread::text || '/' || p_id::text || '.' || v_ext) then
      raise exception 'Pièce jointe invalide.' using errcode = 'check_violation';
    end if;
    if p_name is null or char_length(trim(p_name)) = 0 or char_length(p_name) > 180 then
      raise exception 'Nom de fichier invalide.' using errcode = 'check_violation';
    end if;
    if p_size is null or p_size < 1 or p_size > 10485760 then
      raise exception 'Fichier trop volumineux (10 Mo max).' using errcode = 'check_violation';
    end if;
  end if;
  insert into public.hr_dm_messages (
    id, thread_id, sender_id, body, attachment_path, attachment_name, attachment_mime, attachment_size
  ) values (
    p_id,
    p_thread,
    auth.uid(),
    v_body,
    p_path,
    case when p_path is null then null else trim(p_name) end,
    case when p_path is null then null else p_mime end,
    case when p_path is null then null else p_size end
  );
  return p_id;
end;
$$;

create or replace function public.hr_dm_pulse()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_unread integer := 0;
  v_latest jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('unread', 0, 'latest', null);
  end if;
  perform public.hr_dm_ack_delivered();
  select count(*)::integer into v_unread
  from public.hr_dm_messages m
  join public.hr_dm_threads t on t.id = m.thread_id
  where auth.uid() in (t.user_low, t.user_high)
    and m.sender_id <> auth.uid()
    and m.read_at is null;

  select jsonb_build_object(
    'id', m.id,
    'thread_id', m.thread_id,
    'sender_name', u.full_name,
    'preview', left(case when char_length(trim(m.body)) > 0 then m.body else coalesce(m.attachment_name, 'Pièce jointe') end, 80),
    'created_at', m.created_at
  )
    into v_latest
  from public.hr_dm_messages m
  join public.hr_dm_threads t on t.id = m.thread_id
  join public.sys_users u on u.id = m.sender_id
  where auth.uid() in (t.user_low, t.user_high)
    and m.sender_id <> auth.uid()
    and m.read_at is null
  order by m.created_at desc, m.id desc
  limit 1;

  return jsonb_build_object('unread', coalesce(v_unread, 0), 'latest', v_latest);
end;
$$;

create or replace function public.hr_dm_attachment(p_message uuid)
returns table (storage_path text, file_name text, mime_type text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  return query
    select m.attachment_path, m.attachment_name, m.attachment_mime
    from public.hr_dm_messages m
    where m.id = p_message
      and m.attachment_path is not null
      and public.hr_dm_is_member(m.thread_id);
end;
$$;

revoke all on function public.hr_dm_is_member(uuid) from public;
revoke all on function public.hr_dm_caller_active() from public;
revoke all on function public.hr_dm_role_label(uuid) from public;
revoke all on function public.hr_dm_directory() from public;
revoke all on function public.hr_dm_ack_delivered() from public;
revoke all on function public.hr_dm_mark_read(uuid) from public;
revoke all on function public.hr_dm_open(uuid) from public;
revoke all on function public.hr_dm_list_threads() from public;
revoke all on function public.hr_dm_list_messages(uuid, timestamptz, uuid, integer) from public;
revoke all on function public.hr_dm_send(uuid, uuid, text, text, text, text, bigint) from public;
revoke all on function public.hr_dm_pulse() from public;
revoke all on function public.hr_dm_attachment(uuid) from public;

grant execute on function public.hr_dm_is_member(uuid) to authenticated;
grant execute on function public.hr_dm_directory() to authenticated;
grant execute on function public.hr_dm_mark_read(uuid) to authenticated;
grant execute on function public.hr_dm_open(uuid) to authenticated;
grant execute on function public.hr_dm_list_threads() to authenticated;
grant execute on function public.hr_dm_list_messages(uuid, timestamptz, uuid, integer) to authenticated;
grant execute on function public.hr_dm_send(uuid, uuid, text, text, text, text, bigint) to authenticated;
grant execute on function public.hr_dm_pulse() to authenticated;
grant execute on function public.hr_dm_attachment(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hr-messages',
  'hr-messages',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists hr_messages_select on storage.objects;
create policy hr_messages_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'hr-messages'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png|webp|gif)$'
    and public.hr_dm_is_member(split_part(name, '/', 1)::uuid)
  );

drop policy if exists hr_messages_delete on storage.objects;
create policy hr_messages_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'hr-messages'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png|webp|gif)$'
    and public.hr_dm_is_member(split_part(name, '/', 1)::uuid)
    and not exists (select 1 from public.hr_dm_messages m where m.attachment_path = name)
  );

drop policy if exists hr_messages_insert on storage.objects;
create policy hr_messages_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'hr-messages'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png|webp|gif)$'
    and public.hr_dm_is_member(split_part(name, '/', 1)::uuid)
  );

insert into public.sys_screens (code, path, module, label_fr, label_ar, sort_order)
values ('hr_messagerie', '/rh/messagerie', 'rh', 'Messagerie interne', 'المراسلة الداخلية', 225)
on conflict (code) do update set
  path = excluded.path,
  label_fr = excluded.label_fr,
  label_ar = excluded.label_ar;

insert into public.sys_permissions (role_id, screen_id, can_create, can_read, can_update, can_delete, can_print, can_export)
select r.id, s.id, true, true, true, false, false, false
from public.sys_roles r
cross join public.sys_screens s
where s.code = 'hr_messagerie'
on conflict (role_id, screen_id) do update set
  can_create = true,
  can_read = true,
  can_update = true;

create or replace function public.hr_dm_grant_role()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.sys_permissions (role_id, screen_id, can_create, can_read, can_update, can_delete, can_print, can_export)
  select new.id, s.id, true, true, true, false, false, false
  from public.sys_screens s
  where s.code = 'hr_messagerie'
  on conflict (role_id, screen_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_hr_dm_grant_role on public.sys_roles;
create trigger trg_hr_dm_grant_role
  after insert on public.sys_roles
  for each row execute function public.hr_dm_grant_role();

commit;
