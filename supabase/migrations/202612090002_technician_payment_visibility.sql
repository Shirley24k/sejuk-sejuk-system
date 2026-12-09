-- Technicians may view payment records for their own assigned service orders.
-- Admins and Managers retain access through the existing payments_read_admin_manager policy.
create policy "payments_read_assigned_technician"
on public.payments
for select
to authenticated
using (
  public.current_user_role() = 'Technician'
  and exists (
    select 1
    from public.orders o
    where o.id = payments.order_id
      and o.technician_id = auth.uid()
  )
);
