-- Sejuk Sejuk Service Management System
-- Run this migration in a Supabase project before deploying the Edge Functions.
create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('Admin','Technician','Manager');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.order_status as enum ('New','Assigned','In Progress','Job Done','Reviewed','Closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.service_type as enum ('Aircond cleaning','Repair','Installation','Gas refill','Inspection');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role public.app_role not null default 'Technician',
  branch text,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.technicians (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  name text not null,
  phone text,
  branch text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  address text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  customer_id uuid not null references public.customers(id),
  technician_id uuid references public.technicians(id),
  problem_description text not null,
  service_type public.service_type not null,
  quoted_price numeric(12,2) not null check (quoted_price >= 0),
  admin_notes text,
  status public.order_status not null default 'New',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  assigned_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  reviewed_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.service_reports (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  technician_id uuid not null references public.technicians(id),
  work_done text not null,
  extra_charges numeric(12,2) not null default 0 check (extra_charges >= 0),
  final_amount numeric(12,2) not null check (final_amount >= 0),
  remarks text,
  submitted_at timestamptz not null default now()
);

create table if not exists public.service_attachments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric(12,2) not null check (amount >= 0),
  method text not null check (method in ('Cash','Bank transfer','Card','E-wallet','Other')),
  receipt_path text,
  received_by uuid references public.profiles(id),
  received_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  action text not null,
  actor_id uuid references public.profiles(id),
  actor_name text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_alerts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  severity text not null check (severity in ('low','medium','high')),
  title text not null,
  explanation text not null,
  status text not null default 'Open' check (status in ('Open','Acknowledged','Resolved')),
  created_at timestamptz not null default now()
);

create index if not exists orders_status_idx on public.orders(status);
create index if not exists orders_technician_idx on public.orders(technician_id);
create index if not exists orders_completed_at_idx on public.orders(completed_at);
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);

-- Helper: current authenticated user's role.
create or replace function public.current_user_role()
returns public.app_role language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

alter table public.profiles enable row level security;
alter table public.technicians enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.service_reports enable row level security;
alter table public.service_attachments enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.ai_alerts enable row level security;

-- Profile visibility: users can read their own profile; managers/admins can read team profiles.
create policy "profiles_read_self_or_admin_manager" on public.profiles for select to authenticated
using (id = auth.uid() or public.current_user_role() in ('Admin','Manager'));
create policy "profiles_update_self" on public.profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());

create policy "technicians_read_authenticated" on public.technicians for select to authenticated using (true);
create policy "technicians_manage_admin_manager" on public.technicians for all to authenticated
using (public.current_user_role() in ('Admin','Manager')) with check (public.current_user_role() in ('Admin','Manager'));

create policy "customers_read_authorized" on public.customers for select to authenticated using (public.current_user_role() in ('Admin','Manager','Technician'));
create policy "customers_insert_admin" on public.customers for insert to authenticated with check (public.current_user_role() = 'Admin');
create policy "customers_update_admin" on public.customers for update to authenticated using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');

create policy "orders_read_role_scoped" on public.orders for select to authenticated using (
  public.current_user_role() in ('Admin','Manager') or
  (public.current_user_role() = 'Technician' and technician_id in (select id from public.technicians where profile_id = auth.uid()))
);
create policy "orders_insert_admin" on public.orders for insert to authenticated with check (public.current_user_role() = 'Admin');
create policy "orders_update_admin_manager" on public.orders for update to authenticated
using (public.current_user_role() in ('Admin','Manager')) with check (public.current_user_role() in ('Admin','Manager'));
create policy "orders_update_assigned_technician" on public.orders for update to authenticated
using (public.current_user_role() = 'Technician' and technician_id in (select id from public.technicians where profile_id = auth.uid()))
with check (public.current_user_role() = 'Technician' and technician_id in (select id from public.technicians where profile_id = auth.uid()));

create policy "reports_read_role_scoped" on public.service_reports for select to authenticated using (
  public.current_user_role() in ('Admin','Manager') or technician_id in (select id from public.technicians where profile_id = auth.uid())
);
create policy "reports_insert_assigned_technician" on public.service_reports for insert to authenticated with check (
  technician_id in (select id from public.technicians where profile_id = auth.uid())
);
create policy "reports_update_admin_manager" on public.service_reports for update to authenticated using (public.current_user_role() in ('Admin','Manager')) with check (public.current_user_role() in ('Admin','Manager'));

create policy "attachments_read_role_scoped" on public.service_attachments for select to authenticated using (
  public.current_user_role() in ('Admin','Manager') or exists(select 1 from public.orders o where o.id=order_id and o.technician_id in (select id from public.technicians where profile_id=auth.uid()))
);
create policy "attachments_insert_authenticated" on public.service_attachments for insert to authenticated with check (uploaded_by = auth.uid());
create policy "payments_read_admin_manager" on public.payments for select to authenticated using (public.current_user_role() in ('Admin','Manager'));
create policy "payments_insert_technician_or_admin" on public.payments for insert to authenticated with check (public.current_user_role() in ('Admin','Technician'));
create policy "audit_read_admin_manager" on public.audit_logs for select to authenticated using (public.current_user_role() in ('Admin','Manager'));
create policy "audit_insert_authenticated" on public.audit_logs for insert to authenticated with check (actor_id = auth.uid());
create policy "alerts_read_manager_admin" on public.ai_alerts for select to authenticated using (public.current_user_role() in ('Admin','Manager'));
create policy "alerts_update_manager_admin" on public.ai_alerts for update to authenticated using (public.current_user_role() in ('Admin','Manager')) with check (public.current_user_role() in ('Admin','Manager'));

-- Private bucket. Keep per-object authorization in Storage policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('service-evidence','service-evidence',false,20971520,array['image/jpeg','image/png','image/webp','video/mp4','application/pdf'])
on conflict (id) do nothing;
create policy "evidence_read_authenticated" on storage.objects for select to authenticated
using (bucket_id='service-evidence' and (public.current_user_role() in ('Admin','Manager') or (storage.foldername(name))[1] in (select id::text from public.technicians where profile_id=auth.uid())));
create policy "evidence_upload_authenticated" on storage.objects for insert to authenticated
with check (bucket_id='service-evidence' and auth.uid() is not null);
