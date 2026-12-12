-- Correspondance : suppression selon le droit du module source,
-- et verrouillage des lignes archivées.

begin;

create or replace function public.fin_courrier_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'ARCHIVED' then
      raise exception 'Correspondance archivée : suppression impossible.';
    end if;
    if old.source = 'VENTES' then
      if not public.sal_can('delete'::public.rbac_action) then
        raise exception 'Permission denied';
      end if;
    elsif not public.fin_bank_can_delete() then
      raise exception 'Permission denied';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.status = 'ARCHIVED' then
    raise exception 'Correspondance archivée : modification impossible.';
  end if;

  return new;
end;
$$;

drop policy if exists fin_bank_courriers_write on public.fin_bank_courriers;
drop policy if exists fin_bank_courriers_insert on public.fin_bank_courriers;
drop policy if exists fin_bank_courriers_update on public.fin_bank_courriers;
drop policy if exists fin_bank_courriers_delete on public.fin_bank_courriers;

create policy fin_bank_courriers_insert on public.fin_bank_courriers
  for insert to authenticated
  with check (public.fin_courrier_can_write());

create policy fin_bank_courriers_update on public.fin_bank_courriers
  for update to authenticated
  using (public.fin_courrier_can_write())
  with check (public.fin_courrier_can_write());

create policy fin_bank_courriers_delete on public.fin_bank_courriers
  for delete to authenticated
  using (
    status is distinct from 'ARCHIVED'
    and (
      (source = 'VENTES' and public.sal_can('delete'::public.rbac_action))
      or (coalesce(source, 'BANQUE') = 'BANQUE' and public.fin_bank_can_delete())
    )
  );

drop trigger if exists fin_courrier_guard on public.fin_bank_courriers;
create trigger fin_courrier_guard
before update or delete on public.fin_bank_courriers
for each row execute function public.fin_courrier_guard();

notify pgrst, 'reload schema';

commit;
