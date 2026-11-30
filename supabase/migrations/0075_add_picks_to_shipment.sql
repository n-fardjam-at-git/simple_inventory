create or replace function public.add_picks_to_customer_shipment(
  p_shipment_id uuid,
  p_picks jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  shp public.customer_shipments;
  ord public.customer_orders;
  line record;
  new_line uuid;
  wanted integer;
  found_orders integer := 0;
  has_new boolean;
  added jsonb := '[]'::jsonb;
begin
  if not (public.is_admin() or public.is_warehouse()) then
    raise exception 'not allowed';
  end if;

  if p_picks is null
     or jsonb_typeof(p_picks) <> 'array'
     or jsonb_array_length(p_picks) = 0 then
    raise exception 'Nothing is picked';
  end if;

  select * into shp
  from public.customer_shipments
  where id = p_shipment_id
  for update;
  if not found then
    raise exception 'shipment not found';
  end if;
  if shp.status in ('shipped', 'canceled') then
    raise exception 'This shipment can no longer be changed';
  end if;

  select count(distinct (e->>'order_id')::uuid)
  into wanted
  from jsonb_array_elements(p_picks) e;

  for ord in
    select o.*
    from public.customer_orders o
    where o.id in (
      select (e->>'order_id')::uuid
      from jsonb_array_elements(p_picks) e
    )
    order by o.order_no
  loop
    found_orders := found_orders + 1;

    select exists (
      select 1
      from (
        select distinct (e->>'product_id')::uuid as product_id
        from jsonb_array_elements(p_picks) e
        where (e->>'order_id')::uuid = ord.id
      ) k
      where not exists (
        select 1
        from public.customer_shipment_products sp
        where sp.customer_shipment_id = shp.id
          and sp.customer_order_id = ord.id
          and sp.product_id = k.product_id
      )
    )
    into has_new;

    -- Every picked product of this order is already on the shipment.
    if not has_new then
      continue;
    end if;

    if ord.customer_id <> shp.customer_id then
      raise exception 'Order % belongs to another customer', ord.order_no;
    end if;
    if ord.status not in ('approved', 'picking', 'back_order') then
      raise exception 'Order % can no longer be shipped', ord.order_no;
    end if;
    if public.customer_shipment_address_key(
         ord.ship_address_line1, ord.ship_address_line2, ord.ship_city,
         ord.ship_region, ord.ship_postal_code, ord.ship_country
       ) <> public.customer_shipment_address_key(
         shp.ship_address_line1, shp.ship_address_line2, shp.ship_city,
         shp.ship_region, shp.ship_postal_code, shp.ship_country
       ) then
      raise exception 'Order % has a different ship-to address', ord.order_no;
    end if;
    if public.customer_shipment_address_key(
         ord.bill_address_line1, ord.bill_address_line2, ord.bill_city,
         ord.bill_region, ord.bill_postal_code, ord.bill_country
       ) <> public.customer_shipment_address_key(
         shp.bill_address_line1, shp.bill_address_line2, shp.bill_city,
         shp.bill_region, shp.bill_postal_code, shp.bill_country
       ) then
      raise exception 'Order % has a different bill-to address', ord.order_no;
    end if;
    if lower(btrim(coalesce(ord.terms, ''))) <> lower(btrim(coalesce(shp.terms, ''))) then
      raise exception 'Order % has different terms', ord.order_no;
    end if;
    if ord.shipment_method_id is distinct from shp.shipment_method_id
       or lower(btrim(coalesce(ord.shipping_method, '')))
          <> lower(btrim(coalesce(shp.shipping_method, ''))) then
      raise exception 'Order % has a different shipping method', ord.order_no;
    end if;
    if ord.sales_rep_id is distinct from shp.sales_rep_id then
      raise exception 'Order % has a different sales rep', ord.order_no;
    end if;

    for line in
      select
        k.product_id,
        cop.status,
        cop.price,
        cop.qty,
        p.type,
        coalesce(nullif(btrim(p.name), ''), 'Product') as product_name
      from (
        select distinct (e->>'product_id')::uuid as product_id
        from jsonb_array_elements(p_picks) e
        where (e->>'order_id')::uuid = ord.id
      ) k
      left join public.customer_order_products cop
        on cop.customer_order_id = ord.id
       and cop.product_id = k.product_id
      left join public.products p on p.id = k.product_id
    loop
      if exists (
        select 1
        from public.customer_shipment_products sp
        where sp.customer_shipment_id = shp.id
          and sp.customer_order_id = ord.id
          and sp.product_id = line.product_id
      ) then
        continue;
      end if;

      if line.status is null then
        raise exception '% is no longer on order %', line.product_name, ord.order_no;
      end if;
      if line.status not in ('pending', 'back_order') then
        raise exception '% on order % is no longer open', line.product_name, ord.order_no;
      end if;

      if exists (
        select 1
        from public.customer_shipment_products sp
        join public.customer_shipments s on s.id = sp.customer_shipment_id
        where sp.customer_order_id = ord.id
          and sp.product_id = line.product_id
          and s.id <> shp.id
          and s.status not in ('shipped', 'canceled')
      ) then
        raise exception '% on order % is already on a shipment', line.product_name, ord.order_no;
      end if;

      if line.type = 1 then
        if not exists (
          select 1
          from public.customer_order_cells c
          where c.customer_order_id = ord.id
            and c.product_id = line.product_id
            and c.qty - c.qty_shipped > 0
        ) then
          raise exception '% on order % has nothing left to ship', line.product_name, ord.order_no;
        end if;

        insert into public.customer_shipment_products (
          customer_shipment_id, customer_order_id, product_id
        )
        values (shp.id, ord.id, line.product_id)
        returning id into new_line;

        insert into public.customer_shipment_cells (
          customer_shipment_product_id, size_id, drop_id, qty, price
        )
        select
          new_line,
          c.size_id,
          c.drop_id,
          c.qty - c.qty_shipped,
          line.price + coalesce(c.price, 0)
        from public.customer_order_cells c
        where c.customer_order_id = ord.id
          and c.product_id = line.product_id
          and c.qty - c.qty_shipped > 0;
      else
        if exists (
          select 1
          from public.customer_shipment_products sp
          join public.customer_shipments s on s.id = sp.customer_shipment_id
          where sp.customer_order_id = ord.id
            and sp.product_id = line.product_id
            and s.status <> 'canceled'
        ) then
          raise exception '% on order % is already on a shipment', line.product_name, ord.order_no;
        end if;

        insert into public.customer_shipment_products (
          customer_shipment_id, customer_order_id, product_id, qty, price
        )
        values (
          shp.id,
          ord.id,
          line.product_id,
          case when line.type = 3 then 1 else coalesce(line.qty, 1) end,
          line.price
        );
      end if;

      added := added || jsonb_build_array(
        jsonb_build_object('order_id', ord.id, 'product_id', line.product_id)
      );
    end loop;
  end loop;

  if found_orders <> wanted then
    raise exception 'An order on the pick list is no longer here';
  end if;

  if jsonb_array_length(added) = 0 then
    raise exception 'Those products are already on this shipment.';
  end if;

  -- Picked and boxed goods are no longer finished once more products are added.
  if shp.status in ('picked', 'boxed_ready') then
    update public.customer_shipments
    set status = 'picking'
    where id = shp.id;
  end if;

  return jsonb_build_object(
    'id', shp.id,
    'shipment_no', shp.shipment_no,
    'added', added
  );
end;
$$;

revoke all on function public.add_picks_to_customer_shipment(uuid, jsonb) from public;
grant execute on function public.add_picks_to_customer_shipment(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
