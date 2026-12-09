-- Persistent in-app notifications for Admin and Manager users.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  notification_type text not null check (notification_type in ('job_completed')),
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  unique (recipient_id, order_id, notification_type)
);
create index if not exists notifications_recipient_created_idx on public.notifications(recipient_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications(recipient_id, is_read) where is_read = false;
alter table public.notifications enable row level security;
create policy "notifications_read_own" on public.notifications for select to authenticated using (recipient_id = auth.uid());
create policy "notifications_update_own" on public.notifications for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
grant select on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

create or replace function public.notify_admins_managers_job_completed()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if old.status is distinct from new.status and new.status = 'Job Done' then
    insert into public.notifications (recipient_id, order_id, notification_type, title, message)
    select p.id, new.id, 'job_completed', 'Service job completed',
      'Order ' || new.order_no || ' has been marked Job Done and is ready for review.'
    from public.profiles p where p.role in ('Admin', 'Manager')
    on conflict (recipient_id, order_id, notification_type) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_notify_job_completed on public.orders;
create trigger orders_notify_job_completed after update of status on public.orders
for each row execute function public.notify_admins_managers_job_completed();
