-- Warehouse Dashboard is Off or View. Existing warehouse logins keep it on.
alter table public.profiles
  add column dashboard text not null default 'off' check (dashboard in ('off', 'view'));

update public.profiles
set dashboard = 'view'
where role = 'warehouse';

create or replace function public.duty_level(p_duty text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_role() = 'admin' then 'edit'
    when public.current_role() <> 'warehouse' then 'off'
    else coalesce((
      select case p_duty
        when 'dashboard' then dashboard
        when 'stock' then stock
        when 'sales' then sales
        when 'shipping' then shipping
        when 'production' then production
        else 'off'
      end
      from public.profiles
      where id = auth.uid()
    ), 'off')
  end;
$$;

-- A warehouse login with Dashboard on can read the home summary.
drop policy if exists read_inventory on public.inventory;
create policy read_inventory on public.inventory
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('dashboard')
    or public.can_view('stock')
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('production')
    or exists (
      select 1 from public.products p
      where p.id = inventory.product_id and p.published
    )
  );

drop policy if exists cutting_read on public.cutting_orders;
create policy cutting_read on public.cutting_orders
  for select to authenticated
  using (public.can_view('production') or public.can_view('dashboard'));

drop policy if exists vendors_staff on public.vendors;
create policy vendors_staff on public.vendors
  for select to authenticated
  using (
    public.is_admin()
    or public.current_role() = 'sales_rep'
    or public.can_view('production')
    or public.can_view('dashboard')
  );
