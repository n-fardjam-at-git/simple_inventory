-- Accounting can change a shipment's terms, shipping method, and sales rep
-- while the orders stay on the shipment. Addresses stay locked.
-- After Shipped, Accounting can still add, edit, and remove charges and freight.
-- Merchandise stays locked once the shipment has shipped.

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
    or (public.can_edit('shipping') and public.has_staff_title('Accounting'));
$$;

revoke all on function public.has_staff_title(text) from public;
revoke all on function public.can_ship_customer_shipment() from public;
grant execute on function public.has_staff_title(text) to authenticated;
grant execute on function public.can_ship_customer_shipment() to authenticated;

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
    if old.status = 'shipped' then
      raise exception 'A shipped shipment cannot be deleted';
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
        public.can_edit('shipping')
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
      and not public.customer_shipment_is_open(customer_shipment_id)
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
      and not public.customer_shipment_is_open(customer_shipment_id)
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
      and not public.customer_shipment_is_open(customer_shipment_id)
      and exists (
        select 1
        from public.products p
        where p.id = customer_shipment_products.product_id
          and p.type in (2, 3)
      )
    )
  );

notify pgrst, 'reload schema';
