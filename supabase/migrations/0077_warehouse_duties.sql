alter table public.profiles
  add column stock text not null default 'off' check (stock in ('off', 'view', 'edit')),
  add column sales text not null default 'off' check (sales in ('off', 'view', 'edit')),
  add column shipping text not null default 'off' check (shipping in ('off', 'view', 'edit')),
  add column production text not null default 'off' check (production in ('off', 'view', 'edit'));

update public.profiles
set stock = 'edit', sales = 'edit', shipping = 'edit', production = 'edit'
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

create or replace function public.can_view(p_duty text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.duty_level(p_duty) in ('view', 'edit');
$$;

create or replace function public.can_edit(p_duty text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.duty_level(p_duty) = 'edit';
$$;

revoke all on function public.duty_level(text) from public;
revoke all on function public.can_view(text) from public;
revoke all on function public.can_edit(text) from public;
grant execute on function public.duty_level(text) to authenticated;
grant execute on function public.can_view(text) to authenticated;
grant execute on function public.can_edit(text) to authenticated;

-- Retarget the guards inside the current functions. A view login must not pass a write.
do $$
declare
  r record;
  def text;
  next text;
  kind text;
  repl text;
begin
  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname <> 'is_warehouse'
      and p.prokind = 'f'
  loop
    def := pg_get_functiondef(r.oid);
    if def not like '%is_warehouse()%' then
      continue;
    end if;
    kind := case r.proname
      when 'add_picks_to_customer_shipment' then 'edit:shipping'
      when 'add_order_to_customer_shipment' then 'edit:shipping'
      when 'create_customer_shipment_from_picks' then 'edit:shipping'
      when 'ship_customer_shipment' then 'edit:shipping'
      when 'post_vendor_shipment' then 'edit:production'
      when 'accept_vendor_advice' then 'edit:production'
      when 'return_vendor_advice' then 'edit:production'
      when 'post_cutting_shipment' then 'edit:production'
      when 'vendor_advices_guard' then 'edit:production'
      when 'set_product_location' then 'edit:stock'
      when 'adjust_inventory' then 'edit:stock'
      when 'accept_customer_order_request' then 'edit:sales'
      when 'return_customer_order_request' then 'edit:sales'
      when 'customer_order_requests_guard' then 'edit:sales'
      when 'customer_order_staff_visible' then 'read:orders'
      when 'request_visible' then 'read:sales'
      else null
    end;
    if kind is null then
      raise exception 'A function still uses is_warehouse() and has no duty: %', r.proname;
    end if;
    if kind = 'read:orders' then
      repl := 'public.can_view(''sales'') or public.can_view(''shipping'')';
    elsif kind = 'read:sales' then
      repl := 'public.can_view(''sales'')';
    else
      repl := 'public.can_edit(''' || split_part(kind, ':', 2) || ''')';
    end if;
    next := regexp_replace(
      def,
      'not\s*\(\s*public\.is_admin\(\)\s+or\s+public\.is_warehouse\(\)\s*\)',
      'not (' || repl || ')',
      'g'
    );
    next := regexp_replace(next, 'public\.is_warehouse\(\)', repl, 'g');
    if next = def or next like '%is_warehouse()%' then
      raise exception 'Could not retarget %', r.proname;
    end if;
    execute next;
  end loop;
end $$;

do $$
declare
  r record;
  def text;
  next text;
  repl text := '(public.can_edit(''sales'') or public.current_role() = ''sales_rep'')';
begin
  for r in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('set_order_request_handling', 'set_order_request_staff_reply')
  loop
    def := pg_get_functiondef(r.oid);
    next := replace(def, 'not public.is_staff()', 'not ' || repl);
    next := replace(next, 'not is_staff()', 'not ' || repl);
    if next = def then
      raise exception 'Could not retarget a staff reply function';
    end if;
    execute next;
  end loop;
end $$;

create or replace function public.customer_order_staff_writable(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_edit('sales')
    or exists (
      select 1
      from public.customer_orders o
      where o.id = p_order_id
        and public.sales_rep_services(o.customer_id)
    );
$$;

revoke all on function public.customer_order_staff_writable(uuid) from public;
grant execute on function public.customer_order_staff_writable(uuid) to authenticated;

drop policy if exists customer_orders_staff on public.customer_orders;
drop policy if exists customer_orders_read on public.customer_orders;
drop policy if exists customer_orders_write on public.customer_orders;
create policy customer_orders_read on public.customer_orders
  for select to authenticated
  using (public.customer_order_staff_visible(id));
create policy customer_orders_write on public.customer_orders
  for all to authenticated
  using (public.customer_order_staff_writable(id))
  with check (public.customer_order_staff_writable(id));

drop policy if exists customer_order_products_staff on public.customer_order_products;
drop policy if exists customer_order_products_read on public.customer_order_products;
drop policy if exists customer_order_products_write on public.customer_order_products;
create policy customer_order_products_read on public.customer_order_products
  for select to authenticated
  using (public.customer_order_staff_visible(customer_order_id));
create policy customer_order_products_write on public.customer_order_products
  for all to authenticated
  using (public.customer_order_staff_writable(customer_order_id))
  with check (public.customer_order_staff_writable(customer_order_id));

drop policy if exists customer_order_cells_staff on public.customer_order_cells;
drop policy if exists customer_order_cells_read on public.customer_order_cells;
drop policy if exists customer_order_cells_write on public.customer_order_cells;
create policy customer_order_cells_read on public.customer_order_cells
  for select to authenticated
  using (public.customer_order_staff_visible(customer_order_id));
create policy customer_order_cells_write on public.customer_order_cells
  for all to authenticated
  using (public.customer_order_staff_writable(customer_order_id))
  with check (public.customer_order_staff_writable(customer_order_id));

drop policy if exists corp_staff_write on public.customer_order_request_products;
create policy corp_staff_write on public.customer_order_request_products
  for all to authenticated
  using (
    (public.can_edit('sales') or public.current_role() = 'sales_rep')
    and public.request_visible(request_id)
    and exists (
      select 1
      from public.customer_order_requests r
      where r.id = request_id
        and r.status <> 'accepted'
    )
  )
  with check (
    (public.can_edit('sales') or public.current_role() = 'sales_rep')
    and public.request_visible(request_id)
    and exists (
      select 1
      from public.customer_order_requests r
      where r.id = request_id
        and r.status <> 'accepted'
    )
  );

drop policy if exists corc_staff_write on public.customer_order_request_cells;
create policy corc_staff_write on public.customer_order_request_cells
  for all to authenticated
  using (
    (public.can_edit('sales') or public.current_role() = 'sales_rep')
    and public.request_visible(request_id)
    and exists (
      select 1
      from public.customer_order_requests r
      where r.id = request_id
        and r.status <> 'accepted'
    )
  )
  with check (
    (public.can_edit('sales') or public.current_role() = 'sales_rep')
    and public.request_visible(request_id)
    and exists (
      select 1
      from public.customer_order_requests r
      where r.id = request_id
        and r.status <> 'accepted'
    )
  );

drop policy if exists cust_ship_staff on public.customer_shipments;
drop policy if exists cust_ship_read on public.customer_shipments;
drop policy if exists cust_ship_write on public.customer_shipments;
create policy cust_ship_read on public.customer_shipments
  for select to authenticated
  using (public.can_view('shipping'));
create policy cust_ship_write on public.customer_shipments
  for all to authenticated
  using (public.can_edit('shipping'))
  with check (public.can_edit('shipping'));

drop policy if exists cshp_insert on public.customer_shipment_products;
create policy cshp_insert on public.customer_shipment_products
  for insert to authenticated
  with check (
    public.can_edit('shipping')
    and public.customer_shipment_is_open(customer_shipment_id)
    and customer_order_id is null
    and exists (
      select 1
      from public.products p
      where p.id = customer_shipment_products.product_id
        and p.type in (2, 3)
    )
  );

drop policy if exists cshp_update on public.customer_shipment_products;
create policy cshp_update on public.customer_shipment_products
  for update to authenticated
  using (
    public.can_edit('shipping')
    and public.customer_shipment_is_open(customer_shipment_id)
  )
  with check (
    public.can_edit('shipping')
    and public.customer_shipment_is_open(customer_shipment_id)
  );

drop policy if exists cshp_delete on public.customer_shipment_products;
create policy cshp_delete on public.customer_shipment_products
  for delete to authenticated
  using (
    public.can_edit('shipping')
    and public.customer_shipment_is_open(customer_shipment_id)
  );

drop policy if exists cshc_update on public.customer_shipment_cells;
create policy cshc_update on public.customer_shipment_cells
  for update to authenticated
  using (
    public.can_edit('shipping')
    and exists (
      select 1
      from public.customer_shipment_products sp
      where sp.id = customer_shipment_cells.customer_shipment_product_id
        and public.customer_shipment_is_open(sp.customer_shipment_id)
    )
  )
  with check (
    public.can_edit('shipping')
    and exists (
      select 1
      from public.customer_shipment_products sp
      where sp.id = customer_shipment_cells.customer_shipment_product_id
        and public.customer_shipment_is_open(sp.customer_shipment_id)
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
    or public.can_view('production')
  );

drop policy if exists read_inventory on public.inventory;
create policy read_inventory on public.inventory
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('stock')
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('production')
    or exists (
      select 1 from public.products p
      where p.id = inventory.product_id and p.published
    )
  );

drop policy if exists write_inventory on public.inventory;
create policy write_inventory on public.inventory
  for all to authenticated
  using (public.can_edit('stock'))
  with check (public.can_edit('stock'));

drop policy if exists movements_staff on public.stock_movements;
create policy movements_staff on public.stock_movements
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('stock')
    or public.can_view('shipping')
    or public.can_view('production')
  );

drop policy if exists movements_insert on public.stock_movements;
create policy movements_insert on public.stock_movements
  for insert to authenticated
  with check (public.can_edit('stock'));

drop policy if exists read_customers on public.customers;
create policy read_customers on public.customers
  for select to authenticated
  using (
    public.can_view('sales')
    or public.can_view('shipping')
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
    or public.can_view('production')
  );

drop policy if exists vendors_staff on public.vendors;
create policy vendors_staff on public.vendors
  for select to authenticated
  using (
    public.is_admin()
    or public.current_role() = 'sales_rep'
    or public.can_view('production')
  );

drop policy if exists cutting_read on public.cutting_orders;
create policy cutting_read on public.cutting_orders
  for select to authenticated
  using (public.can_view('production'));

drop policy if exists cutting_write on public.cutting_orders;
create policy cutting_write on public.cutting_orders
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists cop_all on public.cutting_order_products;
drop policy if exists cop_read on public.cutting_order_products;
drop policy if exists cop_write on public.cutting_order_products;
create policy cop_read on public.cutting_order_products
  for select to authenticated
  using (public.can_view('production'));
create policy cop_write on public.cutting_order_products
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists col_all on public.cutting_order_lots;
drop policy if exists col_read on public.cutting_order_lots;
drop policy if exists col_write on public.cutting_order_lots;
create policy col_read on public.cutting_order_lots
  for select to authenticated
  using (public.can_view('production'));
create policy col_write on public.cutting_order_lots
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists cq_all on public.cutting_quantities;
drop policy if exists cq_read on public.cutting_quantities;
drop policy if exists cq_write on public.cutting_quantities;
create policy cq_read on public.cutting_quantities
  for select to authenticated
  using (public.can_view('production'));
create policy cq_write on public.cutting_quantities
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists vs_all on public.vendor_shipments;
drop policy if exists vs_read on public.vendor_shipments;
drop policy if exists vs_write on public.vendor_shipments;
create policy vs_read on public.vendor_shipments
  for select to authenticated
  using (public.can_view('production'));
create policy vs_write on public.vendor_shipments
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists vsp_all on public.vendor_shipment_products;
drop policy if exists vsp_read on public.vendor_shipment_products;
drop policy if exists vsp_write on public.vendor_shipment_products;
create policy vsp_read on public.vendor_shipment_products
  for select to authenticated
  using (public.can_view('production'));
create policy vsp_write on public.vendor_shipment_products
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists vsc_all on public.vendor_shipment_cells;
drop policy if exists vsc_read on public.vendor_shipment_cells;
drop policy if exists vsc_write on public.vendor_shipment_cells;
create policy vsc_read on public.vendor_shipment_cells
  for select to authenticated
  using (public.can_view('production'));
create policy vsc_write on public.vendor_shipment_cells
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists sds_write on public.size_drop_scales;
create policy sds_write on public.size_drop_scales
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists sdsc_write on public.size_drop_scale_cells;
create policy sdsc_write on public.size_drop_scale_cells
  for all to authenticated
  using (public.can_edit('production'))
  with check (public.can_edit('production'));

drop policy if exists vendor_advices_select on public.vendor_advices;
create policy vendor_advices_select on public.vendor_advices
  for select to authenticated
  using (
    public.can_view('production')
    or vendor_id = public.current_vendor_id()
  );

drop policy if exists vendor_advice_products_select on public.vendor_advice_products;
create policy vendor_advice_products_select on public.vendor_advice_products
  for select to authenticated
  using (
    public.can_view('production')
    or exists (
      select 1 from public.vendor_advices a
      where a.id = advice_id
        and a.vendor_id = public.current_vendor_id()
    )
  );

drop policy if exists vendor_advice_cells_select on public.vendor_advice_cells;
create policy vendor_advice_cells_select on public.vendor_advice_cells
  for select to authenticated
  using (
    public.can_view('production')
    or exists (
      select 1
      from public.vendor_advice_products p
      join public.vendor_advices a on a.id = p.advice_id
      where p.id = advice_product_id
        and a.vendor_id = public.current_vendor_id()
    )
  );

drop policy if exists shipment_methods_read on public.shipment_methods;
create policy shipment_methods_read on public.shipment_methods
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('sales')
    or public.can_view('shipping')
  );

drop policy if exists transmission_methods_read on public.transmission_methods;
create policy transmission_methods_read on public.transmission_methods
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('sales')
  );

drop policy if exists payment_terms_read on public.payment_terms;
create policy payment_terms_read on public.payment_terms
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('sales')
    or public.can_view('shipping')
  );

create or replace function public.product_next_arrival(p_product_id uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select min(co.arrival_date)
  from public.cutting_orders co
  join public.cutting_order_products cop on cop.cutting_order_id = co.id
  where (
      public.current_role() = 'sales_rep'
      or public.can_view('stock')
      or public.can_view('sales')
      or public.can_view('shipping')
      or public.can_view('production')
    )
    and cop.product_id = p_product_id
    and co.status
    and cop.status
    and co.date_submitted is not null
    and co.arrival_date >= current_date;
$$;

create or replace function public.product_next_cutting(p_product_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with next_cut as (
    select co.id, co.order_num
    from public.cutting_orders co
    join public.cutting_order_products cop on cop.cutting_order_id = co.id
    where (
        public.current_role() = 'sales_rep'
        or public.can_view('stock')
        or public.can_view('sales')
        or public.can_view('shipping')
        or public.can_view('production')
      )
      and cop.product_id = p_product_id
      and co.status
      and cop.status
      and co.date_submitted is not null
      and co.arrival_date >= current_date
    order by co.arrival_date, co.order_num
    limit 1
  )
  select case
    when n.id is null then null
    else jsonb_build_object(
      'order_num', n.order_num,
      'cells', coalesce((
        select jsonb_agg(jsonb_build_object(
          'size_id', cq.size_id,
          'drop_id', cq.drop_id,
          'qty', cq.qty_ordered
        ))
        from public.cutting_quantities cq
        where cq.cutting_order_id = n.id
          and cq.product_id = p_product_id
          and cq.qty_ordered > 0
      ), '[]'::jsonb)
    )
  end
  from (select 1) stub
  left join next_cut n on true;
$$;

drop policy if exists read_product_images on public.product_images;
create policy read_product_images on public.product_images
  for select to authenticated
  using (
    exists (
      select 1
      from public.products p
      where p.id = product_id
        and (
          p.published = true
          or public.current_role() = 'sales_rep'
          or public.can_view('stock')
          or public.can_view('sales')
          or public.can_view('shipping')
          or public.can_view('production')
        )
    )
  );

do $$
begin
  if to_regclass('public.shipment_priorities') is not null then
    execute 'drop policy if exists shipment_priorities_read on public.shipment_priorities';
    execute 'create policy shipment_priorities_read on public.shipment_priorities for select to authenticated using (public.current_role() = ''sales_rep'' or public.can_view(''shipping''))';
  end if;
end $$;

do $$
begin
  if to_regclass('public.cutting_shipments') is not null then
    execute 'drop policy if exists cs_all on public.cutting_shipments';
    execute 'drop policy if exists cs_read on public.cutting_shipments';
    execute 'drop policy if exists cs_write on public.cutting_shipments';
    execute 'create policy cs_read on public.cutting_shipments for select to authenticated using (public.can_view(''production''))';
    execute 'create policy cs_write on public.cutting_shipments for all to authenticated using (public.can_edit(''production'')) with check (public.can_edit(''production''))';
  end if;
  if to_regclass('public.cutting_shipment_products') is not null then
    execute 'drop policy if exists csp_all on public.cutting_shipment_products';
    execute 'drop policy if exists csp_read on public.cutting_shipment_products';
    execute 'drop policy if exists csp_write on public.cutting_shipment_products';
    execute 'create policy csp_read on public.cutting_shipment_products for select to authenticated using (public.can_view(''production''))';
    execute 'create policy csp_write on public.cutting_shipment_products for all to authenticated using (public.can_edit(''production'')) with check (public.can_edit(''production''))';
  end if;
  if to_regclass('public.cutting_shipment_cells') is not null then
    execute 'drop policy if exists csc_all on public.cutting_shipment_cells';
    execute 'drop policy if exists csc_read on public.cutting_shipment_cells';
    execute 'drop policy if exists csc_write on public.cutting_shipment_cells';
    execute 'create policy csc_read on public.cutting_shipment_cells for select to authenticated using (public.can_view(''production''))';
    execute 'create policy csc_write on public.cutting_shipment_cells for all to authenticated using (public.can_edit(''production'')) with check (public.can_edit(''production''))';
  end if;
end $$;

notify pgrst, 'reload schema';
