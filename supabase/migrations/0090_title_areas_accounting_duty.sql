-- Each warehouse title belongs to one menu: Stock, Sales, Shipping, Accounting, or Production.
-- Accounting is its own duty, Off / View / Edit.
-- A title can stay on a login only while that menu is View or Edit.

alter table public.staff_titles
  add column if not exists area text;

update public.staff_titles
set area = case lower(btrim(name))
  when 'front desk' then 'sales'
  when 'customer service' then 'sales'
  when 'approver' then 'sales'
  when 'picker' then 'shipping'
  when 'checker' then 'shipping'
  when 'shipping desk' then 'shipping'
  when 'accounting' then 'accounting'
  else coalesce(area, 'shipping')
end
where area is null;

alter table public.staff_titles
  alter column area set not null;

alter table public.staff_titles
  drop constraint if exists staff_titles_area_check;

alter table public.staff_titles
  add constraint staff_titles_area_check
  check (area in ('stock', 'sales', 'shipping', 'accounting', 'production'));

alter table public.profiles
  add column if not exists accounting text not null default 'off'
  check (accounting in ('off', 'view', 'edit'));

update public.profiles p
set accounting = p.shipping
where p.role = 'warehouse'
  and exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    where pt.profile_id = p.id
      and lower(btrim(t.name)) = 'accounting'
  );

-- A title already on a login keeps that menu at least at View.
update public.profiles p
set stock = 'view'
where p.role = 'warehouse'
  and p.stock = 'off'
  and exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    where pt.profile_id = p.id
      and t.area = 'stock'
  );

update public.profiles p
set sales = 'view'
where p.role = 'warehouse'
  and p.sales = 'off'
  and exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    where pt.profile_id = p.id
      and t.area = 'sales'
  );

update public.profiles p
set shipping = 'view'
where p.role = 'warehouse'
  and p.shipping = 'off'
  and exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    where pt.profile_id = p.id
      and t.area = 'shipping'
  );

update public.profiles p
set accounting = 'view'
where p.role = 'warehouse'
  and p.accounting = 'off'
  and exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    where pt.profile_id = p.id
      and t.area = 'accounting'
  );

update public.profiles p
set production = 'view'
where p.role = 'warehouse'
  and p.production = 'off'
  and exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    where pt.profile_id = p.id
      and t.area = 'production'
  );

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
        when 'accounting' then accounting
        when 'production' then production
        else 'off'
      end
      from public.profiles
      where id = auth.uid()
    ), 'off')
  end;
$$;

revoke all on function public.duty_level(text) from public;
grant execute on function public.duty_level(text) to authenticated;

create or replace function public.has_staff_title(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    where pt.profile_id = auth.uid()
      and lower(btrim(t.name)) = lower(btrim(p_name))
  );
$$;

create or replace function public.can_ship_customer_shipment()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or (public.can_edit('accounting') and public.has_staff_title('Accounting'));
$$;

revoke all on function public.has_staff_title(text) from public;
revoke all on function public.can_ship_customer_shipment() from public;
grant execute on function public.has_staff_title(text) to authenticated;
grant execute on function public.can_ship_customer_shipment() to authenticated;

create or replace function public.customer_order_staff_visible(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('accounting')
    or public.sales_rep_services((
      select o.customer_id from public.customer_orders o where o.id = p_order_id
    ));
$$;

revoke all on function public.customer_order_staff_visible(uuid) from public;
grant execute on function public.customer_order_staff_visible(uuid) to authenticated;

create or replace function public.warehouse_title_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pid uuid;
  role text;
begin
  if tg_table_name = 'profiles' then
    pid := new.id;
    role := new.role;
    if role <> 'warehouse' then
      delete from public.profile_titles where profile_id = pid;
      return new;
    end if;
  else
    pid := case when tg_op = 'DELETE' then old.profile_id else new.profile_id end;
    select p.role into role from public.profiles p where p.id = pid;
  end if;

  if role = 'warehouse' and not exists (
    select 1 from public.profile_titles t where t.profile_id = pid
  ) then
    raise exception 'Pick at least one title.';
  end if;

  if role = 'warehouse' and exists (
    select 1
    from public.profile_titles pt
    join public.staff_titles t on t.id = pt.title_id
    join public.profiles p on p.id = pt.profile_id
    where pt.profile_id = pid
      and case t.area
        when 'stock' then p.stock
        when 'sales' then p.sales
        when 'shipping' then p.shipping
        when 'accounting' then p.accounting
        when 'production' then p.production
        else 'off'
      end = 'off'
  ) then
    raise exception 'A title needs View or Edit on its menu.';
  end if;

  return coalesce(new, old);
end;
$$;

create or replace function public.staff_title_area_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.profile_titles pt
    join public.profiles p on p.id = pt.profile_id
    where pt.title_id = new.id
      and p.role = 'warehouse'
      and case new.area
        when 'stock' then p.stock
        when 'sales' then p.sales
        when 'shipping' then p.shipping
        when 'accounting' then p.accounting
        when 'production' then p.production
        else 'off'
      end = 'off'
  ) then
    raise exception 'A title needs View or Edit on its menu.';
  end if;
  return new;
end;
$$;

drop trigger if exists staff_title_area_guard on public.staff_titles;
create trigger staff_title_area_guard
  before update of area on public.staff_titles
  for each row execute function public.staff_title_area_guard();

create or replace function public.replace_profile_titles(p_profile_id uuid, p_title_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  wanted uuid[];
  current_role text;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can set titles.';
  end if;
  if p_profile_id is null then
    raise exception 'That login is no longer here.';
  end if;

  select p.role into current_role
  from public.profiles p
  where p.id = p_profile_id;
  if current_role is null then
    raise exception 'That login is no longer here.';
  end if;

  wanted := coalesce(p_title_ids, '{}');
  if exists (
    select 1
    from unnest(wanted) as id
    where id is null
      or not exists (select 1 from public.staff_titles t where t.id = id)
  ) then
    raise exception 'Pick a title.';
  end if;

  if current_role = 'warehouse' and coalesce(cardinality(wanted), 0) < 1 then
    raise exception 'Pick at least one title.';
  end if;

  delete from public.profile_titles
  where profile_id = p_profile_id
    and not (title_id = any (wanted));

  insert into public.profile_titles (profile_id, title_id)
  select p_profile_id, id
  from unnest(wanted) as id
  on conflict do nothing;
end;
$$;

revoke all on function public.replace_profile_titles(uuid, uuid[]) from public;
grant execute on function public.replace_profile_titles(uuid, uuid[]) to authenticated;

create or replace function public.save_warehouse_access(
  p_profile_id uuid,
  p_dashboard text,
  p_stock text,
  p_sales text,
  p_shipping text,
  p_accounting text,
  p_production text,
  p_title_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can set titles.';
  end if;
  update public.profiles
  set
    dashboard = p_dashboard,
    stock = p_stock,
    sales = p_sales,
    shipping = p_shipping,
    accounting = p_accounting,
    production = p_production
  where id = p_profile_id
    and role = 'warehouse';
  if not found then
    raise exception 'That login is no longer here.';
  end if;
  perform public.replace_profile_titles(p_profile_id, p_title_ids);
end;
$$;

revoke all on function public.save_warehouse_access(uuid, text, text, text, text, text, text, uuid[]) from public;
grant execute on function public.save_warehouse_access(uuid, text, text, text, text, text, text, uuid[]) to authenticated;

create or replace function public.customer_shipment_charges_writable(p_shipment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.customer_shipments s
    where s.id = p_shipment_id
      and s.status <> 'canceled'
  );
$$;

revoke all on function public.customer_shipment_charges_writable(uuid) from public;
grant execute on function public.customer_shipment_charges_writable(uuid) to authenticated;

drop policy if exists cust_ship_read on public.customer_shipments;
create policy cust_ship_read on public.customer_shipments
  for select to authenticated
  using (public.can_view('shipping') or public.can_view('accounting'));

drop policy if exists cust_ship_write on public.customer_shipments;
create policy cust_ship_write on public.customer_shipments
  for all to authenticated
  using (public.can_edit('shipping') or public.can_ship_customer_shipment())
  with check (public.can_edit('shipping') or public.can_ship_customer_shipment());

drop policy if exists cshp_insert on public.customer_shipment_products;
create policy cshp_insert on public.customer_shipment_products
  for insert to authenticated
  with check (
    customer_order_id is null
    and exists (
      select 1
      from public.products p
      where p.id = customer_shipment_products.product_id
        and p.type in (2, 3)
    )
    and (
      (
        (public.can_edit('shipping') or public.can_ship_customer_shipment())
        and public.customer_shipment_is_open(customer_shipment_id)
      )
      or (
        public.can_ship_customer_shipment()
        and public.customer_shipment_charges_writable(customer_shipment_id)
        and not public.customer_shipment_is_open(customer_shipment_id)
      )
    )
  );

drop policy if exists cshp_update on public.customer_shipment_products;
create policy cshp_update on public.customer_shipment_products
  for update to authenticated
  using (
    (
      public.can_edit('shipping')
      and public.customer_shipment_is_open(customer_shipment_id)
    )
    or (
      public.can_ship_customer_shipment()
      and public.customer_shipment_charges_writable(customer_shipment_id)
      and exists (
        select 1
        from public.products p
        where p.id = customer_shipment_products.product_id
          and p.type in (2, 3)
      )
    )
  )
  with check (
    (
      public.can_edit('shipping')
      and public.customer_shipment_is_open(customer_shipment_id)
    )
    or (
      public.can_ship_customer_shipment()
      and public.customer_shipment_charges_writable(customer_shipment_id)
      and exists (
        select 1
        from public.products p
        where p.id = customer_shipment_products.product_id
          and p.type in (2, 3)
      )
    )
  );

drop policy if exists cshp_delete on public.customer_shipment_products;
create policy cshp_delete on public.customer_shipment_products
  for delete to authenticated
  using (
    (
      public.can_edit('shipping')
      and public.customer_shipment_is_open(customer_shipment_id)
    )
    or (
      public.can_ship_customer_shipment()
      and public.customer_shipment_charges_writable(customer_shipment_id)
      and exists (
        select 1
        from public.products p
        where p.id = customer_shipment_products.product_id
          and p.type in (2, 3)
      )
    )
  );

drop policy if exists read_products on public.products;
create policy read_products on public.products
  for select to authenticated
  using (
    published = true
    or public.current_role() = 'sales_rep'
    or public.can_view('stock')
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('accounting')
    or public.can_view('production')
  );

drop policy if exists read_inventory on public.inventory;
create policy read_inventory on public.inventory
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('dashboard')
    or public.can_view('stock')
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('accounting')
    or public.can_view('production')
    or exists (
      select 1 from public.products p
      where p.id = inventory.product_id and p.published
    )
  );

drop policy if exists read_customers on public.customers;
create policy read_customers on public.customers
  for select to authenticated
  using (
    public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('accounting')
    or (public.current_role() = 'sales_rep' and sales_rep_id = auth.uid())
    or user_id = auth.uid()
  );

drop policy if exists read_c_addr on public.customer_addresses;
create policy read_c_addr on public.customer_addresses
  for select to authenticated
  using (exists (
    select 1 from public.customers c
    where c.id = customer_id
      and (
        public.can_view('sales')
        or public.can_view('shipping')
        or public.can_view('accounting')
        or (public.current_role() = 'sales_rep' and c.sales_rep_id = auth.uid())
        or c.user_id = auth.uid()
      )
  ));

drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.current_role() = 'sales_rep'
    or public.can_view('stock')
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('accounting')
    or public.can_view('production')
  );

drop policy if exists shipment_methods_read on public.shipment_methods;
create policy shipment_methods_read on public.shipment_methods
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('accounting')
  );

drop policy if exists payment_terms_read on public.payment_terms;
create policy payment_terms_read on public.payment_terms
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('accounting')
  );

drop policy if exists shipment_priorities_read on public.shipment_priorities;
create policy shipment_priorities_read on public.shipment_priorities
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('shipping')
    or public.can_view('accounting')
  );

drop policy if exists profile_titles_read on public.profile_titles;
create policy profile_titles_read on public.profile_titles
  for select to authenticated
  using (
    profile_id = auth.uid()
    or public.is_admin()
    or public.current_role() = 'sales_rep'
    or public.can_view('shipping')
    or public.can_view('accounting')
  );

drop policy if exists staff_titles_read on public.staff_titles;
create policy staff_titles_read on public.staff_titles
  for select to authenticated
  using (
    public.is_admin()
    or public.current_role() = 'sales_rep'
    or public.can_view('shipping')
    or public.can_view('accounting')
  );

notify pgrst, 'reload schema';
