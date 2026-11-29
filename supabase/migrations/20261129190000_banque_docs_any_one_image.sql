-- At least one pièce jointe among Mode / BC / FAC (not Mode AND doc).

begin;

create or replace function public.fin_bank_docs_requirement_error(
  p_mode_label text,
  p_mode_url text,
  p_bc_label text,
  p_bc_url text,
  p_fac_label text,
  p_fac_url text,
  p_line_kind text default 'MANUAL'
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := upper(trim(coalesce(p_line_kind, 'MANUAL')));
  v_any boolean;
begin
  if auth.uid() is null then
    return 'Session requise.';
  end if;
  if public.fin_bank_is_action_admin() then return null; end if;
  if coalesce(current_setting('app.fin_archive_import', true), '') = '1' then
    return null;
  end if;
  if v_kind in ('VIREMENT', 'IMPORT') then return null; end if;

  v_any :=
    nullif(trim(coalesce(p_mode_url, '')), '') is not null
    or nullif(trim(coalesce(p_bc_url, '')), '') is not null
    or nullif(trim(coalesce(p_fac_url, '')), '') is not null;

  if v_any then return null; end if;

  return 'Pièce jointe manquante : joignez au moins une image/PDF (Mode, Bon de Commande ou Facture).';
end;
$$;

create or replace function public.fin_bank_docs_complete(
  p_mode_label text,
  p_mode_url text,
  p_bc_label text,
  p_bc_url text,
  p_fac_label text,
  p_fac_url text,
  p_line_kind text default 'MANUAL'
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.fin_bank_docs_requirement_error(
    p_mode_label, p_mode_url, p_bc_label, p_bc_url, p_fac_label, p_fac_url, p_line_kind
  ) is null;
$$;

commit;
