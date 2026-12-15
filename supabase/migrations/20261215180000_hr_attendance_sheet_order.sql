-- The pointage sheet can follow a saved row order (the workshop paper) ahead of poste and matricule.

begin;

drop function if exists public.hr_attendance_roster();

create function public.hr_attendance_roster()
returns table (
  employee_id uuid,
  matricule text,
  last_name text,
  first_name text,
  poste text,
  site_id uuid,
  site_name text,
  start_date date,
  end_date date,
  status text,
  pointage_order integer,
  pointage_lines jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with seg as (
    select
      a.contract_id,
      a.site_id,
      greatest(a.effective_from, c.start_date) as seg_start,
      lead(a.effective_from) over (partition by a.contract_id order by a.effective_from) as next_from
    from public.hr_contract_assignments a
    join public.hr_contracts c on c.id = a.contract_id
  )
  select
    c.employee_id,
    e.matricule,
    e.last_name,
    e.first_name,
    coalesce(nullif(btrim(c.poste_fr), ''), nullif(btrim(c.poste_ar), ''), '') as poste,
    g.site_id,
    s.name_fr as site_name,
    case
      when e.affiliation_legacy or e.affiliation_start is null then g.seg_start
      else greatest(g.seg_start, e.affiliation_start)
    end as start_date,
    case
      when g.next_from is null then c.end_date
      when c.end_date is null then g.next_from - 1
      else least(c.end_date, g.next_from - 1)
    end as end_date,
    c.status::text as status,
    case
      when (e.attrs->>'pointage_order') ~ '^[0-9]+$' then (e.attrs->>'pointage_order')::integer
      else null
    end as pointage_order,
    case
      when jsonb_typeof(e.attrs->'pointage_lines') = 'object' then e.attrs->'pointage_lines'
      else '{}'::jsonb
    end as pointage_lines
  from seg g
  join public.hr_contracts c on c.id = g.contract_id
  join public.hr_employees e on e.id = c.employee_id
  join public.ref_sites s on s.id = g.site_id
  where (c.end_date is null or g.seg_start <= c.end_date)
    and (g.next_from is null or g.seg_start < g.next_from)
    and public.erp_can_see_site(g.site_id)
    and public.erp_has_perm('hr_attendance', 'read'::public.rbac_action, g.site_id)
    and (
      e.affiliation_legacy
      or (
        e.affiliation_start is not null
        and (c.end_date is null or c.end_date >= e.affiliation_start)
        and (g.next_from is null or g.next_from > e.affiliation_start)
      )
    )
  order by c.employee_id, g.site_id, g.seg_start desc;
$$;

revoke all on function public.hr_attendance_roster() from public, anon;
grant execute on function public.hr_attendance_roster() to authenticated;

commit;
