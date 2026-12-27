-- Security hardening before any GED work.
-- Apply on Staging only. Do not run this against production from a laptop.

begin;

-- ---------------------------------------------------------------------------
-- Employee visibility follows the site of a contract. A card with no contract
-- stays visible to a global assignment (site_id null), which is how RH creates it.
-- ---------------------------------------------------------------------------
create or replace function public.erp_can_see_employee(p_employee uuid, p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.erp_is_super_admin(p_uid)
    or exists (
      select 1
      from public.hr_contracts c
      where c.employee_id = p_employee
        and public.erp_can_see_site(c.site_id, p_uid)
    )
    or (
      not exists (select 1 from public.hr_contracts c where c.employee_id = p_employee)
      and exists (
        select 1
        from public.sys_user_site_roles usr
        where usr.user_id = p_uid
          and usr.site_id is null
      )
    );
$$;

create or replace function public.erp_can_read_hr_sensitive(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.erp_is_super_admin(p_uid)
    or exists (
      select 1
      from public.sys_user_site_roles usr
      join public.sys_roles r on r.id = usr.role_id
      where usr.user_id = p_uid
        and r.code = 'ADMIN_RH'
    )
    or public.erp_has_perm('hr_payroll', 'read', null, p_uid);
$$;

revoke all on function public.erp_can_see_employee(uuid, uuid) from public;
revoke all on function public.erp_can_read_hr_sensitive(uuid) from public;
grant execute on function public.erp_can_see_employee(uuid, uuid) to authenticated;
grant execute on function public.erp_can_read_hr_sensitive(uuid) to authenticated;

drop policy if exists hr_emp_read on public.hr_employees;
create policy hr_emp_read on public.hr_employees
  for select to authenticated
  using (
    public.erp_has_perm('employees', 'read', null)
    and public.erp_can_see_employee(id)
  );

drop policy if exists hr_emp_write on public.hr_employees;
create policy hr_emp_write on public.hr_employees
  for all to authenticated
  using (
    public.erp_has_perm('employees', 'update', null)
    and public.erp_can_see_employee(id)
  )
  with check (
    public.erp_has_perm('employees', 'update', null)
    and public.erp_can_see_employee(id)
  );

drop policy if exists hr_civil_read on public.hr_employee_civil;
create policy hr_civil_read on public.hr_employee_civil
  for select to authenticated
  using (public.erp_has_perm('employees', 'read', null) and public.erp_can_see_employee(employee_id));

drop policy if exists hr_civil_write on public.hr_employee_civil;
create policy hr_civil_write on public.hr_employee_civil
  for all to authenticated
  using (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id))
  with check (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id));

drop policy if exists hr_contacts_read on public.hr_employee_contacts;
create policy hr_contacts_read on public.hr_employee_contacts
  for select to authenticated
  using (public.erp_has_perm('employees', 'read', null) and public.erp_can_see_employee(employee_id));

drop policy if exists hr_contacts_write on public.hr_employee_contacts;
create policy hr_contacts_write on public.hr_employee_contacts
  for all to authenticated
  using (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id))
  with check (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id));

drop policy if exists hr_bank_read on public.hr_employee_bank;
create policy hr_bank_read on public.hr_employee_bank
  for select to authenticated
  using (public.erp_has_perm('employees', 'read', null) and public.erp_can_see_employee(employee_id));

drop policy if exists hr_bank_write on public.hr_employee_bank;
create policy hr_bank_write on public.hr_employee_bank
  for all to authenticated
  using (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id))
  with check (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id));

drop policy if exists hr_social_read on public.hr_employee_social;
create policy hr_social_read on public.hr_employee_social
  for select to authenticated
  using (public.erp_has_perm('employees', 'read', null) and public.erp_can_see_employee(employee_id));

drop policy if exists hr_social_write on public.hr_employee_social;
create policy hr_social_write on public.hr_employee_social
  for all to authenticated
  using (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id))
  with check (public.erp_has_perm('employees', 'update', null) and public.erp_can_see_employee(employee_id));

-- NSS, NIN and bank account numbers are not readable through the table API.
-- Payroll and ADMIN_RH read them through hr_sensitive_employees.
revoke select on public.hr_employees from authenticated, anon;
grant select (
  id, matricule, last_name, first_name, birth_date, irg_category, status, hired_at,
  created_at, updated_at, last_name_ar, first_name_ar, photo_url, attrs,
  employment_status, exit_date, affiliation_legacy, affiliation_start,
  fiche_done_at, fiche_reference
) on public.hr_employees to authenticated;

revoke select on public.hr_employee_bank from authenticated, anon;
grant select (employee_id, payment_mode_code, updated_at) on public.hr_employee_bank to authenticated;

create or replace function public.hr_sensitive_employees(p_ids uuid[])
returns table (
  employee_id uuid,
  nss text,
  nin text,
  account_no text,
  account_key text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.erp_can_read_hr_sensitive() then
    return;
  end if;
  return query
  select e.id, e.nss, e.nin, b.account_no, b.account_key
  from public.hr_employees e
  left join public.hr_employee_bank b on b.employee_id = e.id
  where e.id = any (p_ids)
    and public.erp_can_see_employee(e.id);
end;
$$;

create or replace function public.hr_find_employee_identity(p_column text, p_value text)
returns table (id uuid, matricule text, last_name text, first_name text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if not (
    public.erp_can_read_hr_sensitive()
    or public.erp_has_perm('employees', 'update', null)
  ) then
    return;
  end if;
  if p_column = 'nss' then
    return query
    select e.id, e.matricule, e.last_name, e.first_name
    from public.hr_employees e
    where e.nss = p_value
    limit 5;
  elsif p_column = 'nin' then
    return query
    select e.id, e.matricule, e.last_name, e.first_name
    from public.hr_employees e
    where e.nin = p_value
    limit 5;
  end if;
end;
$$;

revoke all on function public.hr_sensitive_employees(uuid[]) from public;
revoke all on function public.hr_find_employee_identity(text, text) from public;
grant execute on function public.hr_sensitive_employees(uuid[]) to authenticated;
grant execute on function public.hr_find_employee_identity(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- hr-docs: site filter, no DELETE
-- ---------------------------------------------------------------------------
create or replace function public.erp_hr_docs_visible(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_folder text;
begin
  if p_name is null or p_name like '%..%' then
    return false;
  end if;
  if p_name like 'courrier/%' then
    return public.erp_has_perm('hr_mail', 'read', null);
  end if;
  if p_name like 'courrier-secret/%' then
    return public.erp_has_perm('hr_mail_secret', 'read', null);
  end if;
  if p_name like 'contrats-pdf/%' or p_name like 'signed-pdf/%' then
    return public.erp_has_perm('contracts', 'read', null)
      or public.erp_has_perm('contracts', 'update', null)
      or public.erp_has_perm('hr_documents', 'read', null);
  end if;
  v_folder := split_part(p_name, '/', 1);
  if v_folder ~ '^[0-9a-f-]{36}$' then
    if exists (select 1 from public.hr_employees e where e.id = v_folder::uuid) then
      return public.erp_can_see_employee(v_folder::uuid)
        and (
          public.erp_has_perm('hr_documents', 'read', null)
          or public.erp_has_perm('employees', 'read', null)
        );
    end if;
    if exists (select 1 from public.hr_candidates c where c.id = v_folder::uuid) then
      return exists (
        select 1 from public.hr_candidates c
        where c.id = v_folder::uuid
          and (c.site_id is null or public.erp_can_see_site(c.site_id))
      ) and (
        public.erp_has_perm('hr_candidates', 'read', null)
        or public.erp_has_perm('employees', 'update', null)
      );
    end if;
  end if;
  return false;
end;
$$;

revoke all on function public.erp_hr_docs_visible(text) from public;
grant execute on function public.erp_hr_docs_visible(text) to authenticated;

drop policy if exists hr_docs_select on storage.objects;
create policy hr_docs_select on storage.objects
  for select to authenticated
  using (bucket_id = 'hr-docs' and public.erp_hr_docs_visible(name));

drop policy if exists hr_docs_insert on storage.objects;
create policy hr_docs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'hr-docs'
    and public.erp_hr_docs_visible(name)
    and (
      public.erp_has_perm('hr_documents', 'update', null)
      or public.erp_has_perm('employees', 'update', null)
      or public.erp_has_perm('hr_candidates', 'update', null)
      or public.erp_has_perm('contracts', 'update', null)
      or (name like 'courrier/%' and public.erp_has_perm('hr_mail', 'update', null))
      or (
        name like 'courrier-secret/%'
        and public.erp_has_perm('hr_mail', 'update', null)
        and public.erp_has_perm('hr_mail_secret', 'read', null)
      )
    )
  );

drop policy if exists hr_docs_update on storage.objects;
create policy hr_docs_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'hr-docs'
    and public.erp_hr_docs_visible(name)
    and (
      public.erp_has_perm('hr_documents', 'update', null)
      or public.erp_has_perm('employees', 'update', null)
      or public.erp_has_perm('hr_candidates', 'update', null)
      or public.erp_has_perm('contracts', 'update', null)
      or (name like 'courrier/%' and public.erp_has_perm('hr_mail', 'update', null))
      or (
        name like 'courrier-secret/%'
        and public.erp_has_perm('hr_mail', 'update', null)
        and public.erp_has_perm('hr_mail_secret', 'read', null)
      )
    )
  )
  with check (bucket_id = 'hr-docs' and public.erp_hr_docs_visible(name));

drop policy if exists hr_docs_delete on storage.objects;

drop policy if exists hr_mail_delete on public.hr_mail;
revoke delete on public.hr_mail from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Courrier counters: clients cannot insert or rewrite the sequence.
-- The security-definer numbering functions keep incrementing it.
-- ---------------------------------------------------------------------------
revoke insert, update, delete on public.fin_bank_courrier_counters from authenticated, anon;
revoke insert, update, delete on public.fin_bank_courrier_in_counters from authenticated, anon;

create or replace function public.fin_courrier_counter_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.last_no < old.last_no then
    raise exception 'Le compteur de courrier ne peut pas diminuer.';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Le compteur de courrier ne peut pas être supprimé.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_fin_courrier_counter_guard on public.fin_bank_courrier_counters;
create trigger trg_fin_courrier_counter_guard
  before update or delete on public.fin_bank_courrier_counters
  for each row execute function public.fin_courrier_counter_guard();

drop trigger if exists trg_fin_courrier_in_counter_guard on public.fin_bank_courrier_in_counters;
create trigger trg_fin_courrier_in_counter_guard
  before update or delete on public.fin_bank_courrier_in_counters
  for each row execute function public.fin_courrier_counter_guard();

-- ---------------------------------------------------------------------------
-- doc-assets becomes private. The app serves files through a session route.
-- ---------------------------------------------------------------------------
update storage.buckets set public = false where id = 'doc-assets';

drop policy if exists doc_assets_select on storage.objects;
create policy doc_assets_select on storage.objects
  for select to authenticated
  using (bucket_id = 'doc-assets');

commit;
