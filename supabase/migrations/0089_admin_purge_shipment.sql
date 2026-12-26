-- Admin can delete a shipped shipment, and can purge a shipment with its orders.
-- Staff with edit can still delete a canceled shipment or a canceled order.
-- A canceled order cannot be edited. Only Admin can delete an order that has shipped quantity.
-- Purge leaves inventory as it is. Stock movements keep their rows and lose the shipment id.

alter table public.stock_movements
  drop constraint if exists stock_movements_customer_shipment_id_fkey;

alter table public.stock_movements
  add constraint stock_movements_customer_shipment_id_fkey
  foreign key (customer_shipment_id) references public.customer_shipments(id)
  on delete set null;

alter table public.customer_order_requests
  drop constraint if exists customer_order_requests_accepted_order_id_fkey;

alter table public.customer_order_requests
  add constraint customer_order_requests_accepted_order_id_fkey
  foreign key (accepted_order_id) references public.customer_orders(id)
  on delete set null;

create or replace function public.customer_shipments_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_lines boolean;
  has_orders boolean;
begin
  if tg_op = 'DELETE' then
    if old.status = 'shipped' and not public.is_admin() then
      raise exception 'Only Admin can delete a shipped shipment';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'A shipment starts as pending';
    end if;
    new.date_shipped := null;
    new.created_by := auth.uid();
  else
    new.shipment_no := old.shipment_no;
    new.created_at := old.created_at;
    new.created_by := old.created_by;

    if old.status = 'canceled' then
      raise exception 'A canceled shipment cannot be changed';
    end if;

    if old.status = 'shipped' then
      if (to_jsonb(new) - 'tracking_no' - 'notes' - 'sage_invoice_no' - 'updated_at' - 'updated_by')
         is distinct from
         (to_jsonb(old) - 'tracking_no' - 'notes' - 'sage_invoice_no' - 'updated_at' - 'updated_by') then
        raise exception 'A shipped shipment cannot be changed';
      end if;
    else
      if new.status = 'shipped' then
        if coalesce(current_setting('app.customer_shipping', true), '') <> '1' then
          raise exception 'Use Ship to ship a shipment';
        end if;
        if new.date_shipped is null then
          new.date_shipped := current_date;
        end if;
      else
        new.date_shipped := null;
      end if;

      select
        exists (
          select 1
          from public.customer_shipment_products sp
          where sp.customer_shipment_id = old.id
        ),
        exists (
          select 1
          from public.customer_shipment_products sp
          where sp.customer_shipment_id = old.id
            and sp.customer_order_id is not null
        )
      into has_lines, has_orders;

      if has_lines and new.customer_id is distinct from old.customer_id then
        raise exception 'Remove the products before changing the customer';
      end if;

      if has_orders and row(
        new.ship_address_line1, new.ship_address_line2, new.ship_city,
        new.ship_region, new.ship_postal_code, new.ship_country,
        new.bill_address_line1, new.bill_address_line2, new.bill_city,
        new.bill_region, new.bill_postal_code, new.bill_country
      ) is distinct from row(
        old.ship_address_line1, old.ship_address_line2, old.ship_city,
        old.ship_region, old.ship_postal_code, old.ship_country,
        old.bill_address_line1, old.bill_address_line2, old.bill_city,
        old.bill_region, old.bill_postal_code, old.bill_country
      ) then
        raise exception 'Remove the orders before changing the addresses';
      end if;
    end if;
  end if;

  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create or replace function public.customer_order_has_shipped(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.customer_order_cells c
    where c.customer_order_id = p_order_id
      and c.qty_shipped > 0
  );
$$;

revoke all on function public.customer_order_has_shipped(uuid) from public;
grant execute on function public.customer_order_has_shipped(uuid) to authenticated;

create or replace function public.customer_orders_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if public.customer_order_has_shipped(old.id) and not public.is_admin() then
      raise exception 'Only Admin can delete an order that has shipped';
    end if;
    return old;
  end if;

  if old.status = 'canceled'
     and coalesce(current_setting('app.order_status_sync', true), '') <> '1' then
    raise exception 'A canceled order cannot be changed';
  end if;
  return new;
end;
$$;

drop trigger if exists customer_orders_edit_guard on public.customer_orders;
create trigger customer_orders_edit_guard
  before update or delete on public.customer_orders
  for each row
  execute function public.customer_orders_edit_guard();

create or replace function public.customer_order_lines_canceled_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  oid uuid;
  st text;
begin
  oid := coalesce(new.customer_order_id, old.customer_order_id);
  select status into st
  from public.customer_orders
  where id = oid;
  if found and st = 'canceled' then
    raise exception 'A canceled order cannot be changed';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists customer_order_products_canceled_guard on public.customer_order_products;
create trigger customer_order_products_canceled_guard
  before insert or update or delete on public.customer_order_products
  for each row
  execute function public.customer_order_lines_canceled_guard();

drop trigger if exists customer_order_cells_canceled_guard on public.customer_order_cells;
create trigger customer_order_cells_canceled_guard
  before insert or update or delete on public.customer_order_cells
  for each row
  execute function public.customer_order_lines_canceled_guard();

-- Deletes the shipment and its lines. Then deletes each order on it that is on no other shipment.
-- Inventory is left as it is.
create or replace function public.purge_customer_shipment(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  order_ids uuid[];
  oid uuid;
begin
  if not public.is_admin() then
    raise exception 'Only Admin can purge a shipment';
  end if;

  if not exists (select 1 from public.customer_shipments where id = p_shipment_id) then
    raise exception 'That shipment is no longer here';
  end if;

  select coalesce(array_agg(distinct sp.customer_order_id), '{}')
  into order_ids
  from public.customer_shipment_products sp
  where sp.customer_shipment_id = p_shipment_id
    and sp.customer_order_id is not null;

  delete from public.customer_shipments
  where id = p_shipment_id;

  foreach oid in array order_ids
  loop
    if not exists (
      select 1
      from public.customer_shipment_products sp
      where sp.customer_order_id = oid
    ) then
      delete from public.customer_orders
      where id = oid;
    end if;
  end loop;
end;
$$;

revoke all on function public.purge_customer_shipment(uuid) from public;
grant execute on function public.purge_customer_shipment(uuid) to authenticated;

notify pgrst, 'reload schema';
