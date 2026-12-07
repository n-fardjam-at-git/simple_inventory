-- Last arrival on the product, and one saved period each time the next
-- receipt replaces it. Shipping and inventory edits do not change these.

alter table public.products
  add column if not exists last_arrived date,
  add column if not exists stock_level int;

alter table public.products drop constraint if exists products_arrival_stock_pair;
alter table public.products
  add constraint products_arrival_stock_pair
  check ((last_arrived is null) = (stock_level is null));

alter table public.products drop constraint if exists products_arrival_stock_merchandise;
alter table public.products
  add constraint products_arrival_stock_merchandise
  check (last_arrived is null or type = 1);

create table public.product_arrival_spans (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  arrived_on date not null,
  stock_level int not null,
  next_arrived_on date not null,
  on_hand_before int not null,
  created_at timestamptz not null default now()
);

create index product_arrival_spans_product_idx
  on public.product_arrival_spans (product_id, arrived_on);

alter table public.product_arrival_spans enable row level security;

drop policy if exists product_arrival_spans_read on public.product_arrival_spans;
create policy product_arrival_spans_read on public.product_arrival_spans
  for select to authenticated
  using (
    public.current_role() = 'sales_rep'
    or public.can_view('stock')
    or public.can_view('sales')
    or public.can_view('shipping')
    or public.can_view('production')
  );

grant select on public.product_arrival_spans to authenticated;

-- Same post as 0041, then the arrival figures. No trigger.
create or replace function public.post_vendor_shipment(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec record;
  prod record;
  closed_cutting int;
  closed_product text;
  closed_product_cutting int;
  v_received date;
  on_hand int;
  received_qty int;
  prev_arrived date;
  prev_level int;
begin
  if not (public.is_admin() or public.is_warehouse()) then
    raise exception 'not allowed';
  end if;
  if not exists (select 1 from public.vendor_shipments where id = p_shipment_id) then
    raise exception 'shipment not found';
  end if;
  if public.vendor_shipment_is_posted(p_shipment_id) then
    raise exception 'already posted';
  end if;

  select co.order_num
  into closed_cutting
  from public.vendor_shipment_products sp
  join public.cutting_orders co on co.id = sp.cutting_order_id
  where sp.shipment_id = p_shipment_id
    and co.status is distinct from true
  order by co.order_num
  limit 1;
  if closed_cutting is not null then
    raise exception 'Cutting % is closed', closed_cutting;
  end if;

  select
    coalesce(nullif(btrim(p.name), ''), 'Product'),
    co.order_num
  into closed_product, closed_product_cutting
  from public.vendor_shipment_products sp
  join public.cutting_orders co on co.id = sp.cutting_order_id
  join public.products p on p.id = sp.product_id
  left join public.cutting_order_products cop
    on cop.cutting_order_id = sp.cutting_order_id
   and cop.product_id = sp.product_id
  where sp.shipment_id = p_shipment_id
    and (cop.product_id is null or cop.status is distinct from true)
  order by co.order_num, 1
  limit 1;
  if closed_product is not null then
    raise exception '% on cutting % is complete', closed_product, closed_product_cutting;
  end if;

  for rec in
    select
      sp.cutting_order_id,
      sp.product_id,
      c.size_id,
      c.drop_id,
      c.qty
    from public.vendor_shipment_products sp
    join public.vendor_shipment_cells c on c.shipment_product_id = sp.id
    where sp.shipment_id = p_shipment_id
      and c.qty <> 0
  loop
    insert into public.inventory (product_id, size_id, drop_id, qty_on_hand, reorder_point)
    values (rec.product_id, rec.size_id, rec.drop_id, rec.qty, 0)
    on conflict (product_id, size_id, drop_id)
    do update set qty_on_hand = public.inventory.qty_on_hand + excluded.qty_on_hand;

    insert into public.cutting_quantities (
      cutting_order_id, product_id, size_id, drop_id, qty_ordered, qty_received
    )
    values (
      rec.cutting_order_id, rec.product_id, rec.size_id, rec.drop_id, 0, rec.qty
    )
    on conflict (cutting_order_id, product_id, size_id, drop_id)
    do update set qty_received = public.cutting_quantities.qty_received + excluded.qty_received;

    insert into public.stock_movements (
      type, qty, product_id, size_id, drop_id, vendor_shipment_id, user_id
    ) values (
      'receive', rec.qty, rec.product_id, rec.size_id, rec.drop_id, p_shipment_id, auth.uid()
    );
  end loop;

  select received_date into v_received
  from public.vendor_shipments
  where id = p_shipment_id;

  for prod in
    select distinct sp.product_id
    from public.vendor_shipment_products sp
    join public.products p on p.id = sp.product_id
    where sp.shipment_id = p_shipment_id
      and p.type = 1
  loop
    select coalesce(sum(i.qty_on_hand), 0)
    into on_hand
    from public.inventory i
    where i.product_id = prod.product_id;

    select coalesce(sum(c.qty), 0)
    into received_qty
    from public.vendor_shipment_products sp
    join public.vendor_shipment_cells c on c.shipment_product_id = sp.id
    where sp.shipment_id = p_shipment_id
      and sp.product_id = prod.product_id;

    select pr.last_arrived, pr.stock_level
    into prev_arrived, prev_level
    from public.products pr
    where pr.id = prod.product_id
    for update;

    if prev_arrived is not null and prev_level is not null then
      insert into public.product_arrival_spans (
        product_id, arrived_on, stock_level, next_arrived_on, on_hand_before
      ) values (
        prod.product_id,
        prev_arrived,
        prev_level,
        v_received,
        on_hand - received_qty
      );
    end if;

    update public.products
    set last_arrived = v_received,
        stock_level = on_hand
    where id = prod.product_id;
  end loop;

  update public.vendor_shipments
  set posted = true, posted_at = now(), received_by = auth.uid()
  where id = p_shipment_id;
end;
$$;

notify pgrst, 'reload schema';
