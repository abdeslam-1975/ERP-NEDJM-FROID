-- Relax docs rule: only a pièce jointe (image/PDF) is required.
-- Mode image + (BC image OR FAC image). Labels/N°/date optional.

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
  v_msgs text[] := array[]::text[];
  v_mode_ok boolean;
  v_bc_ok boolean;
  v_fac_ok boolean;
begin
  if auth.uid() is null then
    return 'Session requise.';
  end if;
  if public.fin_bank_is_action_admin() then return null; end if;
  if coalesce(current_setting('app.fin_archive_import', true), '') = '1' then
    return null;
  end if;
  if v_kind in ('VIREMENT', 'IMPORT') then return null; end if;

  v_mode_ok := nullif(trim(coalesce(p_mode_url, '')), '') is not null;
  v_bc_ok := nullif(trim(coalesce(p_bc_url, '')), '') is not null;
  v_fac_ok := nullif(trim(coalesce(p_fac_url, '')), '') is not null;

  if not v_mode_ok then
    v_msgs := array_append(
      v_msgs,
      'Mode de paiement manquant : pièce jointe (image/PDF) obligatoire.'
    );
  end if;

  if not v_bc_ok and not v_fac_ok then
    v_msgs := array_append(
      v_msgs,
      'Facture ou Bon de Commande : joignez au moins une pièce (image/PDF) pour l''un des deux.'
    );
  end if;

  if cardinality(v_msgs) = 0 then return null; end if;
  return array_to_string(v_msgs, ' ');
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
