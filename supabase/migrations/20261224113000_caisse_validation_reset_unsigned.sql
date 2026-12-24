-- Annule le remplissage automatique : une opération n’est validée
-- que si un gérant / super-admin a réellement signé (validated_by renseigné).

begin;

select set_config('caisse.skip_guard', 'on', true);

update public.caisse_operations
set
  gerant_validated_at = null,
  gerant_validated_by = null,
  admin_validated_at = null,
  admin_validated_by = null
where gerant_validated_by is null
  and admin_validated_by is null
  and (gerant_validated_at is not null or admin_validated_at is not null);

select set_config('caisse.skip_guard', 'off', true);

create or replace function public.caisse_user_names(p_ids uuid[])
returns table (id uuid, full_name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.id, u.full_name
  from public.sys_users u
  where public.caisse_can_access()
    and u.id = any (coalesce(p_ids, '{}'::uuid[]));
$$;

revoke all on function public.caisse_user_names(uuid[]) from public;
grant execute on function public.caisse_user_names(uuid[]) to authenticated;

commit;

notify pgrst, 'reload schema';
