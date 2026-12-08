-- Authentication hardening and transactional order workflow RPCs.
-- Run after 202612080001_initial_schema.sql.

-- Do not allow users to promote themselves by editing their own profile role.
create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Profile roles can only be changed by a trusted administrator';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_role_change on public.profiles;
create trigger profiles_prevent_role_change
before update on public.profiles
for each row execute function public.prevent_profile_role_change();

create sequence if not exists public.service_order_number_seq start with 1001;

create or replace function public.create_service_order(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_problem_description text,
  p_service_type public.service_type,
  p_quoted_price numeric,
  p_technician_id uuid default null,
  p_admin_notes text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_customer_id uuid;
  v_order_id uuid;
  v_order_no text;
  v_actor_name text;
begin
  if auth.uid() is null or public.current_user_role() <> 'Admin' then
    raise exception 'Only authenticated Admin users can create service orders';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) = 0
     or length(trim(coalesce(p_customer_phone, ''))) = 0
     or length(trim(coalesce(p_customer_address, ''))) = 0
     or length(trim(coalesce(p_problem_description, ''))) = 0 then
    raise exception 'Customer and problem details are required';
  end if;
  if p_quoted_price is null or p_quoted_price < 0 then
    raise exception 'Quoted price must be zero or greater';
  end if;
  if p_technician_id is not null and not exists (
    select 1 from public.technicians where id = p_technician_id and is_active = true
  ) then
    raise exception 'Selected technician is unavailable';
  end if;

  insert into public.customers(name, phone, address)
  values(trim(p_customer_name), trim(p_customer_phone), trim(p_customer_address))
  returning id into v_customer_id;

  v_order_no := 'SS-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY') || '-' || lpad(nextval('public.service_order_number_seq')::text, 4, '0');

  insert into public.orders(
    order_no, customer_id, technician_id, problem_description, service_type,
    quoted_price, admin_notes, status, created_by, assigned_at
  ) values (
    v_order_no, v_customer_id, p_technician_id, trim(p_problem_description), p_service_type,
    p_quoted_price, nullif(trim(coalesce(p_admin_notes, '')), ''),
    case when p_technician_id is null then 'New'::public.order_status else 'Assigned'::public.order_status end,
    auth.uid(), case when p_technician_id is null then null else now() end
  ) returning id into v_order_id;

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  insert into public.audit_logs(order_id, action, actor_id, actor_name, metadata)
  values (v_order_id, 'Order created', auth.uid(), v_actor_name, jsonb_build_object('order_no', v_order_no));

  return v_order_id;
end;
$$;

create or replace function public.assign_service_order(p_order_id uuid, p_technician_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_actor_name text;
  v_order_status public.order_status;
begin
  if auth.uid() is null or public.current_user_role() <> 'Admin' then
    raise exception 'Only Admin users can assign technicians';
  end if;
  if not exists (select 1 from public.technicians where id = p_technician_id and is_active = true) then
    raise exception 'Selected technician is unavailable';
  end if;
  select status into v_order_status from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order_status not in ('New', 'Assigned') then raise exception 'Only new or assigned orders can be reassigned'; end if;

  update public.orders set technician_id = p_technician_id, status = 'Assigned', assigned_at = now(), updated_at = now()
  where id = p_order_id;
  select full_name into v_actor_name from public.profiles where id = auth.uid();
  insert into public.audit_logs(order_id, action, actor_id, actor_name)
  values (p_order_id, 'Technician assigned', auth.uid(), v_actor_name);
end;
$$;

create or replace function public.update_service_order_status(p_order_id uuid, p_new_status public.order_status)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_role public.app_role;
  v_technician_id uuid;
  v_old_status public.order_status;
  v_actor_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  v_role := public.current_user_role();
  select technician_id, status into v_technician_id, v_old_status
  from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  if v_role = 'Technician' then
    if not exists (select 1 from public.technicians where id = v_technician_id and profile_id = auth.uid()) then
      raise exception 'You can only update your own assigned jobs';
    end if;
    if not (p_new_status = 'In Progress' and v_old_status = 'Assigned') then
      raise exception 'Technicians can only start an assigned job; submit a completion report to mark it done';
    end if;
  elsif v_role = 'Admin' then
    raise exception 'Use the assignment workflow for Admin order changes';
  elsif v_role = 'Manager' then
    if not ((p_new_status = 'Reviewed' and v_old_status = 'Job Done') or (p_new_status = 'Closed' and v_old_status = 'Reviewed')) then
      raise exception 'Managers can review completed jobs and close reviewed jobs only';
    end if;
  else
    raise exception 'Your role is not permitted to change this order';
  end if;

  update public.orders
  set status = p_new_status,
      started_at = case when p_new_status = 'In Progress' then now() else started_at end,
      reviewed_at = case when p_new_status = 'Reviewed' then now() else reviewed_at end,
      closed_at = case when p_new_status = 'Closed' then now() else closed_at end,
      updated_at = now()
  where id = p_order_id;

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  insert into public.audit_logs(order_id, action, actor_id, actor_name)
  values (p_order_id, 'Status changed to ' || p_new_status::text, auth.uid(), v_actor_name);
end;
$$;

create or replace function public.submit_service_report(
  p_order_id uuid,
  p_work_done text,
  p_extra_charges numeric default 0,
  p_remarks text default null
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_technician_id uuid;
  v_quoted_price numeric;
  v_status public.order_status;
  v_actor_name text;
begin
  if auth.uid() is null or public.current_user_role() <> 'Technician' then
    raise exception 'Only authenticated technicians can submit completion reports';
  end if;
  select technician_id, quoted_price, status into v_technician_id, v_quoted_price, v_status
  from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if not exists (select 1 from public.technicians where id = v_technician_id and profile_id = auth.uid()) then
    raise exception 'You can only complete your own assigned jobs';
  end if;
  if v_status <> 'In Progress' then raise exception 'Start the job before submitting a completion report'; end if;
  if length(trim(coalesce(p_work_done, ''))) = 0 then raise exception 'Work done description is required'; end if;
  if p_extra_charges is null or p_extra_charges < 0 then raise exception 'Extra charges must be zero or greater'; end if;

  insert into public.service_reports(order_id, technician_id, work_done, extra_charges, final_amount, remarks)
  values (p_order_id, v_technician_id, trim(p_work_done), p_extra_charges, v_quoted_price + p_extra_charges, nullif(trim(coalesce(p_remarks, '')), ''));

  update public.orders set status = 'Job Done', completed_at = now(), updated_at = now() where id = p_order_id;
  select full_name into v_actor_name from public.profiles where id = auth.uid();
  insert into public.audit_logs(order_id, action, actor_id, actor_name)
  values (p_order_id, 'Completion report submitted', auth.uid(), v_actor_name);
end;
$$;

grant execute on function public.create_service_order(text,text,text,text,public.service_type,numeric,uuid,text) to authenticated;
grant execute on function public.assign_service_order(uuid,uuid) to authenticated;
grant execute on function public.update_service_order_status(uuid,public.order_status) to authenticated;
grant execute on function public.submit_service_report(uuid,text,numeric,text) to authenticated;

-- The RPCs are intentionally callable only by signed-in users.
revoke all on function public.create_service_order(text,text,text,text,public.service_type,numeric,uuid,text) from public, anon;
revoke all on function public.assign_service_order(uuid,uuid) from public, anon;
revoke all on function public.update_service_order_status(uuid,public.order_status) from public, anon;
revoke all on function public.submit_service_report(uuid,text,numeric,text) from public, anon;
grant usage, select on sequence public.service_order_number_seq to authenticated;
