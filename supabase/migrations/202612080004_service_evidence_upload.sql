-- Sejuk Sejuk Service Management System
-- Migration 004: restrict service-evidence uploads to the assigned technician
-- for an order that is currently In Progress.
--
-- The frontend uploads files to the private service-evidence bucket using
-- the signed-in technician's Supabase session. Express then validates the
-- uploaded object path and writes service_attachments metadata with the
-- service report.
--
-- Run after migrations 001, 002, and 003.

begin;

-- Migration 001 allowed any authenticated user to upload to this bucket.
-- Remove that broad policy so it cannot override the stricter policy below.
drop policy if exists "evidence_upload_authenticated" on storage.objects;

drop policy if exists "evidence_upload_assigned_technician" on storage.objects;
create policy "evidence_upload_assigned_technician"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'service-evidence'
  and public.current_user_role() = 'Technician'::public.app_role
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (
    select 1
    from public.orders o
    where o.id::text = (storage.foldername(name))[2]
      and o.technician_id = auth.uid()
      and o.status = 'In Progress'::public.order_status
  )
);

-- Permit the app to remove partially uploaded files if report submission
-- fails. Once the order leaves In Progress, this policy no longer permits
-- the technician to delete its evidence.
drop policy if exists "evidence_delete_assigned_technician" on storage.objects;
create policy "evidence_delete_assigned_technician"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'service-evidence'
  and public.current_user_role() = 'Technician'::public.app_role
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (
    select 1
    from public.orders o
    where o.id::text = (storage.foldername(name))[2]
      and o.technician_id = auth.uid()
      and o.status = 'In Progress'::public.order_status
  )
);

commit;

-- Verification (run separately):
--
-- select policyname, cmd
-- from pg_policies
-- where schemaname = 'storage'
--   and tablename = 'objects'
--   and policyname like 'evidence_%'
-- order by policyname;
