-- Flag « Toutes banques » : allows SYNTHÈSE (global KPI) for non-admin users
-- who are authorized to work across all bank accounts.

begin;

alter table public.fin_bank_action_policies
  add column if not exists all_banks boolean not null default false;

comment on column public.fin_bank_action_policies.all_banks is
  'When true, user may open SYNTHÈSE (totals across all banks). Admins always can.';

drop function if exists public.fin_bank_upsert_action_policy(
  uuid, boolean, boolean, integer, text, boolean, integer, text
);

create or replace function public.fin_bank_upsert_action_policy(
  p_user_id uuid,
  p_can_edit boolean,
  p_can_delete boolean,
  p_window_value integer,
  p_window_unit text,
  p_active boolean default true,
  p_create_backdate_value integer default null,
  p_create_backdate_unit text default null,
  p_all_banks boolean default false
)
returns public.fin_bank_action_policies
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.fin_bank_action_policies%rowtype;
  v_create_value integer := p_create_backdate_value;
  v_create_unit text := nullif(lower(trim(coalesce(p_create_backdate_unit, ''))), '');
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.fin_bank_is_action_admin() then
    raise exception 'Réservé à l''administrateur Banque';
  end if;
  if p_user_id is null then raise exception 'Utilisateur requis'; end if;
  if p_window_value is null or p_window_value < 1 then
    raise exception 'Durée ACTION invalide';
  end if;
  if lower(coalesce(p_window_unit, '')) not in ('hour', 'day', 'week', 'month', 'year') then
    raise exception 'Unité ACTION invalide (hour/day/week/month/year)';
  end if;
  if (v_create_value is null) <> (v_create_unit is null) then
    raise exception 'Fenêtre date de saisie incomplete (valeur + unité)';
  end if;
  if v_create_value is not null and v_create_value < 1 then
    raise exception 'Durée date de saisie invalide';
  end if;
  if v_create_unit is not null
     and v_create_unit not in ('hour', 'day', 'week', 'month', 'year') then
    raise exception 'Unité date de saisie invalide';
  end if;
  if not exists (select 1 from public.sys_users u where u.id = p_user_id) then
    raise exception 'Utilisateur introuvable';
  end if;

  insert into public.fin_bank_action_policies as p (
    user_id, can_edit, can_delete, window_value, window_unit, active,
    create_backdate_value, create_backdate_unit, all_banks, created_by, updated_at
  ) values (
    p_user_id,
    coalesce(p_can_edit, true),
    coalesce(p_can_delete, true),
    p_window_value,
    lower(p_window_unit),
    coalesce(p_active, true),
    v_create_value,
    v_create_unit,
    coalesce(p_all_banks, false),
    auth.uid(),
    now()
  )
  on conflict (user_id) do update set
    can_edit = excluded.can_edit,
    can_delete = excluded.can_delete,
    window_value = excluded.window_value,
    window_unit = excluded.window_unit,
    active = excluded.active,
    create_backdate_value = excluded.create_backdate_value,
    create_backdate_unit = excluded.create_backdate_unit,
    all_banks = excluded.all_banks,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.fin_bank_upsert_action_policy(
  uuid, boolean, boolean, integer, text, boolean, integer, text, boolean
) to authenticated;

commit;
