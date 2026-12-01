create table public.shipment_priorities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order integer not null unique
);

insert into public.shipment_priorities (name, sort_order) values
  ('Immediate', 10),
  ('Rush 1', 20),
  ('Rush 2', 30),
  ('Normal', 40);

alter table public.shipment_methods
  add column priority_id uuid references public.shipment_priorities (id);

update public.shipment_methods m
set priority_id = p.id
from public.shipment_priorities p
where p.name = 'Immediate'
  and (m.shipper, m.method) in (
    ('FedEx', 'First Overnight'),
    ('UPS', 'Next Day Air Early')
  );

update public.shipment_methods m
set priority_id = p.id
from public.shipment_priorities p
where p.name = 'Rush 1'
  and (m.shipper, m.method) in (
    ('FedEx', 'Priority Overnight'),
    ('FedEx', 'Standard Overnight'),
    ('UPS', 'Next Day Air'),
    ('UPS', 'Next Day Air Saver')
  );

update public.shipment_methods m
set priority_id = p.id
from public.shipment_priorities p
where p.name = 'Rush 2'
  and (m.shipper, m.method) in (
    ('FedEx', '2Day'),
    ('FedEx', '2Day A.M.'),
    ('FedEx', 'Express Saver'),
    ('UPS', '2nd Day Air'),
    ('UPS', '2nd Day Air A.M.'),
    ('UPS', '3 Day Select')
  );

update public.shipment_methods m
set priority_id = p.id
from public.shipment_priorities p
where p.name = 'Normal'
  and (
    (m.shipper, m.method) in (
      ('FedEx', 'Ground'),
      ('FedEx', 'Home Delivery'),
      ('UPS', 'Ground')
    )
    or (m.shipper is null and m.method = 'Pickup')
  );

do $$
begin
  if exists (select 1 from public.shipment_methods where priority_id is null) then
    raise exception 'A shipment method has no priority';
  end if;
end $$;

alter table public.shipment_methods
  alter column priority_id set not null;

alter table public.customer_shipments
  add column priority_id uuid references public.shipment_priorities (id);

alter table public.shipment_priorities enable row level security;

create policy shipment_priorities_read on public.shipment_priorities
  for select to authenticated
  using (public.is_staff());

create policy shipment_priorities_write on public.shipment_priorities
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update, delete on public.shipment_priorities to authenticated;

create or replace function public.customer_shipments_priority_default()
returns trigger
language plpgsql
as $$
begin
  if new.priority_id is null and new.shipment_method_id is not null then
    select m.priority_id into new.priority_id
    from public.shipment_methods m
    where m.id = new.shipment_method_id;
  end if;
  return new;
end;
$$;

create trigger customer_shipments_priority_default
  before insert or update on public.customer_shipments
  for each row execute function public.customer_shipments_priority_default();

create or replace function public.create_customer_shipment_from_picks(
  p_customer_id uuid,
  p_picks jsonb,
  p_priority_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  created jsonb;
begin
  if p_priority_id is not null
     and not exists (select 1 from public.shipment_priorities where id = p_priority_id) then
    raise exception 'Pick a priority';
  end if;

  created := public.create_customer_shipment_from_picks(p_customer_id, p_picks);

  if p_priority_id is not null then
    update public.customer_shipments
    set priority_id = p_priority_id
    where id = (created->>'id')::uuid;
  end if;

  return created;
end;
$$;

create or replace function public.add_picks_to_customer_shipment(
  p_shipment_id uuid,
  p_picks jsonb,
  p_priority_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  added jsonb;
begin
  if p_priority_id is not null
     and not exists (select 1 from public.shipment_priorities where id = p_priority_id) then
    raise exception 'Pick a priority';
  end if;

  added := public.add_picks_to_customer_shipment(p_shipment_id, p_picks);

  if p_priority_id is not null then
    update public.customer_shipments
    set priority_id = p_priority_id
    where id = p_shipment_id;
  end if;

  return added;
end;
$$;

revoke all on function public.create_customer_shipment_from_picks(uuid, jsonb, uuid) from public;
grant execute on function public.create_customer_shipment_from_picks(uuid, jsonb, uuid) to authenticated;

revoke all on function public.add_picks_to_customer_shipment(uuid, jsonb, uuid) from public;
grant execute on function public.add_picks_to_customer_shipment(uuid, jsonb, uuid) to authenticated;

notify pgrst, 'reload schema';
