-- A surcharge can be a percent of the merchandise on an order or a shipment.
-- 0.0300 is 3%. Null keeps today's quantity × price. The dollar amount is
-- worked out when the order or shipment is added up, not stored.

alter table public.products
  add column if not exists charge_rate numeric(6,4);

alter table public.products drop constraint if exists products_charge_rate_check;
alter table public.products
  add constraint products_charge_rate_check
  check (charge_rate is null or (charge_rate >= 0 and charge_rate <= 1));

alter table public.products drop constraint if exists products_charge_rate_surcharge;
alter table public.products
  add constraint products_charge_rate_surcharge
  check (charge_rate is null or type = 2);

alter table public.customer_order_products
  add column if not exists charge_rate numeric(6,4);
alter table public.customer_order_products drop constraint if exists customer_order_products_charge_rate_check;
alter table public.customer_order_products
  add constraint customer_order_products_charge_rate_check
  check (charge_rate is null or (charge_rate >= 0 and charge_rate <= 1));

alter table public.customer_shipment_products
  add column if not exists charge_rate numeric(6,4);
alter table public.customer_shipment_products drop constraint if exists customer_shipment_products_charge_rate_check;
alter table public.customer_shipment_products
  add constraint customer_shipment_products_charge_rate_check
  check (charge_rate is null or (charge_rate >= 0 and charge_rate <= 1));

alter table public.customer_order_request_products
  add column if not exists charge_rate numeric(6,4);
alter table public.customer_order_request_products drop constraint if exists customer_order_request_products_charge_rate_check;
alter table public.customer_order_request_products
  add constraint customer_order_request_products_charge_rate_check
  check (charge_rate is null or (charge_rate >= 0 and charge_rate <= 1));

-- Accept copies the proposal line as it always has. This fills the rate from
-- that proposal when the new order line did not set one, then keeps qty 1 and
-- price 0 so the dollars are not frozen.
create or replace function public.copy_order_charge_rate()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  req uuid;
begin
  if new.charge_rate is null then
    select o.request_id into req
    from public.customer_orders o
    where o.id = new.customer_order_id;
    if req is not null then
      select rp.charge_rate into new.charge_rate
      from public.customer_order_request_products rp
      where rp.request_id = req
        and rp.product_id = new.product_id;
    end if;
  end if;
  if new.charge_rate is not null then
    new.qty := 1;
    new.price := 0;
  end if;
  return new;
end;
$$;

drop trigger if exists customer_order_products_charge_rate on public.customer_order_products;
create trigger customer_order_products_charge_rate
  before insert on public.customer_order_products
  for each row execute function public.copy_order_charge_rate();

-- Adding an order onto a shipment copies the order line's rate. A percent
-- line does not keep the order's dollar price.
create or replace function public.copy_shipment_charge_rate()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.charge_rate is null and new.customer_order_id is not null then
    select cop.charge_rate into new.charge_rate
    from public.customer_order_products cop
    where cop.customer_order_id = new.customer_order_id
      and cop.product_id = new.product_id;
  end if;
  if new.charge_rate is not null then
    new.qty := 1;
    new.price := 0;
  end if;
  return new;
end;
$$;

drop trigger if exists customer_shipment_products_charge_rate on public.customer_shipment_products;
create trigger customer_shipment_products_charge_rate
  before insert on public.customer_shipment_products
  for each row execute function public.copy_shipment_charge_rate();

notify pgrst, 'reload schema';
