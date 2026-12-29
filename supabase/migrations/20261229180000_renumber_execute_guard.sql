-- Ferme l'exécution directe de la renumérotation banque, et exige une session
-- caisse capable d'enregistrer une opération avant de renuméroter le journal.
-- Les fonctions internes SECURITY DEFINER (postgres) continuent d'appeler
-- fin_bank_renumber. L'application caisse appelle encore le RPC avec la session
-- de l'utilisateur juste après l'enregistrement.

begin;

revoke all on function public.fin_bank_renumber(uuid) from public, anon, authenticated, service_role;

create or replace function public.caisse_can_renumber()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  f record;
begin
  if auth.uid() is null or not public.caisse_can_access() then
    return false;
  end if;

  select * into f from public.caisse_flags() limit 1;
  if not found then
    return false;
  end if;

  -- Même périmètre que l'écriture du journal :
  -- achat en son nom, achat pour autrui, mouvements de caisse, modification.
  return f.is_admin
    or f.can_edit
    or f.caisse_ops
    or f.buy_for_others
    or char_length(trim(coalesce(f.actor_name, ''))) > 0;
end;
$$;

revoke all on function public.caisse_can_renumber() from public, anon, authenticated, service_role;

create or replace function public.caisse_renumber_active_operations()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
set statement_timeout = '60s'
set lock_timeout = '15s'
as $$
declare
  v_count integer;
begin
  -- Un appel API porte toujours un rôle JWT. Le SQL direct et les migrations n'en ont pas.
  if auth.uid() is null then
    if coalesce(auth.role(), '') <> '' then
      raise exception 'Session requise.' using errcode = 'P0001';
    end if;
  elsif not public.caisse_can_renumber() then
    raise exception 'Accès caisse refusé.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(872314001);
  perform set_config('caisse.skip_guard', 'on', true);

  -- Étape A : tous les N° sur des slots uniques (hors 1..n et -1..-n).
  with all_ops as (
    select id, row_number() over (order by id) as rn
    from public.caisse_operations
  )
  update public.caisse_operations o
  set op_number = -1500000000 - all_ops.rn
  from all_ops
  where o.id = all_ops.id;

  -- Étape B : voidées → -1 .. -n
  with numbered as (
    select
      id,
      row_number() over (order by voided_at nulls last, created_at, id) as rn
    from public.caisse_operations
    where voided_at is not null
  )
  update public.caisse_operations o
  set op_number = -numbered.rn
  from numbered
  where o.id = numbered.id;

  -- Étape C : actives → 1 .. n (ordre chronologique = même règle que le journal / Bon_N)
  with ordered as (
    select
      id,
      row_number() over (order by op_date, created_at, id) as rn
    from public.caisse_operations
    where voided_at is null
  )
  update public.caisse_operations o
  set op_number = ordered.rn
  from ordered
  where o.id = ordered.id;

  perform set_config('caisse.skip_guard', 'off', true);

  select count(*)::integer into v_count
  from public.caisse_operations
  where voided_at is null;

  if v_count = 0 then
    perform setval('public.caisse_op_seq', 1, false);
  else
    perform setval('public.caisse_op_seq', v_count, true);
  end if;

  return v_count;
exception
  when others then
    perform set_config('caisse.skip_guard', 'off', true);
    raise;
end;
$$;

revoke all on function public.caisse_renumber_active_operations() from public, anon, service_role;
grant execute on function public.caisse_renumber_active_operations() to authenticated;

comment on function public.fin_bank_renumber(uuid) is
  'Renumérotation interne des lignes banque. Exécution directe refusée.';
comment on function public.caisse_renumber_active_operations() is
  'Renumérote le journal caisse. Réservé à une session caisse qui peut enregistrer une opération.';
comment on function public.caisse_can_renumber() is
  'Vrai si la session peut faire renuméroter le journal caisse.';

notify pgrst, 'reload schema';

commit;
