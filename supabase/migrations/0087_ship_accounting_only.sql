-- Ship a customer shipment: admin, or warehouse with Shipping at Edit and the Accounting title.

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

do $$
declare
  def text;
  next text;
begin
  def := pg_get_functiondef('public.ship_customer_shipment(uuid, date)'::regprocedure);
  next := replace(
    def,
    'if not (public.can_edit(''shipping'')) then',
    'if not public.can_ship_customer_shipment() then'
  );
  if next = def then
    next := replace(
      def,
      'if not (public.is_admin() or public.is_warehouse()) then',
      'if not public.can_ship_customer_shipment() then'
    );
  end if;
  if next = def then
    raise exception 'Could not retarget ship_customer_shipment';
  end if;
  execute next;
end $$;

notify pgrst, 'reload schema';
