-- Sejuk Sejuk Service Management System
-- Migration 003: normalize technician identity and operational data.
-- Run AFTER migrations 001 and 002.
-- This migration preserves existing technician rows and rewrites existing
-- orders/service_reports technician references before changing the PK.
-- The Express API must be updated to use the new columns after this migration.

begin;

-- ---------------------------------------------------------------------------
-- 0. Preconditions: every technician must already be linked to a Technician
--    profile. This prevents silently orphaning existing technician records.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
    from public.technicians t
    left join public.profiles p on p.id = t.profile_id
    where t.profile_id is null
       or p.id is null
       or p.role <> 'Technician'::public.app_role
  ) then
    raise exception 'Migration aborted: every technician must have a linked profile with role Technician.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Extend profiles with the account active flag.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_active boolean not null default true;

-- ---------------------------------------------------------------------------
-- 2. Add technician-only operational fields.
--    Employee IDs are deterministic for existing rows and unique going forward.
-- ---------------------------------------------------------------------------
alter table public.technicians
  add column if not exists employee_id text,
  add column if not exists hourly_rate numeric(10,2) not null default 0,
  add column if not exists availability_status text not null default 'Available';

update public.technicians
set employee_id = 'TECH-' || upper(substr(profile_id::text, 1, 8))
where employee_id is null;

alter table public.technicians
  alter column employee_id set not null;

create unique index if not exists technicians_employee_id_uidx
  on public.technicians(employee_id);

-- Ensure operational values are constrained.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.technicians'::regclass
      and conname = 'technicians_hourly_rate_nonnegative'
  ) then
    alter table public.technicians
      add constraint technicians_hourly_rate_nonnegative check (hourly_rate >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.technicians'::regclass
      and conname = 'technicians_availability_status_check'
  ) then
    alter table public.technicians
      add constraint technicians_availability_status_check
      check (availability_status in ('Available', 'Unavailable'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Remove policies that depend on the old technicians.id/name/is_active
--    columns. They are recreated against the new profile_id primary key.
-- ---------------------------------------------------------------------------
drop policy if exists "technicians_read_authenticated" on public.technicians;
drop policy if exists "technicians_manage_admin_manager" on public.technicians;
drop policy if exists "orders_read_role_scoped" on public.orders;
drop policy if exists "orders_update_assigned_technician" on public.orders;
drop policy if exists "reports_read_role_scoped" on public.service_reports;
drop policy if exists "reports_insert_assigned_technician" on public.service_reports;
drop policy if exists "attachments_read_role_scoped" on public.service_attachments;
drop policy if exists "evidence_read_authenticated" on storage.objects;

-- ---------------------------------------------------------------------------
-- 4. Remove old FKs, translate old technician IDs to profile IDs, then
--    recreate the FKs against technicians.profile_id.
-- ---------------------------------------------------------------------------
alter table public.orders
  drop constraint if exists orders_technician_id_fkey;

alter table public.service_reports
  drop constraint if exists service_reports_technician_id_fkey;

-- Keep all existing assignments and report ownership by translating the
-- former technicians.id values to the corresponding profiles.id values.
update public.orders o
set technician_id = t.profile_id
from public.technicians t
where o.technician_id = t.id;

update public.service_reports sr
set technician_id = t.profile_id
from public.technicians t
where sr.technician_id = t.id;

-- Drop the old technician PK and the old unique constraint on profile_id.
alter table public.technicians
  drop constraint if exists technicians_pkey;
alter table public.technicians
  drop constraint if exists technicians_profile_id_key;

alter table public.technicians
  alter column profile_id set not null;

alter table public.technicians
  add constraint technicians_pkey primary key (profile_id);

alter table public.orders
  add constraint orders_technician_id_fkey
  foreign key (technician_id) references public.technicians(profile_id)
  on delete set null;

alter table public.service_reports
  add constraint service_reports_technician_id_fkey
  foreign key (technician_id) references public.technicians(profile_id);

-- ---------------------------------------------------------------------------
-- 5. Remove duplicated fields now owned by profiles and replace old PK id.
-- ---------------------------------------------------------------------------
alter table public.technicians
  drop column if exists id,
  drop column if exists name,
  drop column if exists phone,
  drop column if exists branch,
  drop column if exists is_active;

-- ---------------------------------------------------------------------------
-- 6. Recreate RLS policies using profile IDs directly.
-- ---------------------------------------------------------------------------
create policy "technicians_read_authenticated"
on public.technicians for select to authenticated
using (true);

create policy "technicians_manage_admin_manager"
on public.technicians for all to authenticated
using (public.current_user_role() in ('Admin','Manager'))
with check (public.current_user_role() in ('Admin','Manager'));

create policy "orders_read_role_scoped"
on public.orders for select to authenticated
using (
  public.current_user_role() in ('Admin','Manager')
  or (public.current_user_role() = 'Technician' and technician_id = auth.uid())
);

create policy "orders_update_assigned_technician"
on public.orders for update to authenticated
using (
  public.current_user_role() = 'Technician'
  and technician_id = auth.uid()
)
with check (
  public.current_user_role() = 'Technician'
  and technician_id = auth.uid()
);

create policy "reports_read_role_scoped"
on public.service_reports for select to authenticated
using (
  public.current_user_role() in ('Admin','Manager')
  or technician_id = auth.uid()
);

create policy "reports_insert_assigned_technician"
on public.service_reports for insert to authenticated
with check (
  technician_id = auth.uid()
  and exists (
    select 1 from public.orders o
    where o.id = order_id and o.technician_id = auth.uid()
  )
);

create policy "attachments_read_role_scoped"
on public.service_attachments for select to authenticated
using (
  public.current_user_role() in ('Admin','Manager')
  or exists (
    select 1 from public.orders o
    where o.id = order_id and o.technician_id = auth.uid()
  )
);

-- Storage evidence paths should use the authenticated technician profile UUID
-- as the first folder segment (profile_id), not the retired technicians.id.
create policy "evidence_read_authenticated"
on storage.objects for select to authenticated
using (
  bucket_id = 'service-evidence'
  and (
    public.current_user_role() in ('Admin','Manager')
    or (storage.foldername(name))[1] = auth.uid()::text
  )
);

-- ---------------------------------------------------------------------------
-- 7. Remove obsolete Supabase RPC workflow functions from migration 002.
--    The selected architecture now performs these workflows through Express.
--    Dropping them avoids leaving callable functions that reference old columns.
-- ---------------------------------------------------------------------------
drop function if exists public.create_service_order(text,text,text,text,public.service_type,numeric,uuid,text);
drop function if exists public.assign_service_order(uuid,uuid);
drop function if exists public.update_service_order_status(uuid,public.order_status);
drop function if exists public.submit_service_report(uuid,text,numeric,text);

commit;

-- ---------------------------------------------------------------------------
-- Post-migration verification (run separately after this migration):
--
-- select t.profile_id, t.employee_id, t.hourly_rate,
--        t.availability_status, p.full_name, p.role, p.is_active
-- from public.technicians t
-- join public.profiles p on p.id = t.profile_id
-- order by p.full_name;
--
-- select o.order_no, o.technician_id, p.full_name, o.status
-- from public.orders o
-- left join public.profiles p on p.id = o.technician_id;
--
-- select sr.order_id, sr.technician_id, p.full_name
-- from public.service_reports sr
-- left join public.profiles p on p.id = sr.technician_id;
-- ---------------------------------------------------------------------------
