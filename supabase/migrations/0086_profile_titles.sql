-- A warehouse login can hold several job titles, and must hold at least one.

insert into public.staff_titles (name)
select seed.name
from (values
  ('Customer Service'),
  ('Approver'),
  ('Shipping Desk'),
  ('Accounting')
) as seed(name)
where not exists (
  select 1
  from public.staff_titles t
  where lower(btrim(t.name)) = lower(seed.name)
);

create table public.profile_titles (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  title_id uuid not null references public.staff_titles (id) on delete restrict,
  primary key (profile_id, title_id)
);

create index profile_titles_title_idx on public.profile_titles (title_id);

insert into public.profile_titles (profile_id, title_id)
select p.id, p.title_id
from public.profiles p
where p.title_id is not null
on conflict do nothing;

alter table public.profiles drop column title_id;

alter table public.profile_titles enable row level security;

create policy profile_titles_read on public.profile_titles
  for select to authenticated
  using (
    profile_id = auth.uid()
    or public.is_admin()
    or public.current_role() = 'sales_rep'
    or public.can_view('shipping')
  );

create policy profile_titles_write on public.profile_titles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update, delete on public.profile_titles to authenticated;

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

  return coalesce(new, old);
end;
$$;

drop trigger if exists warehouse_profile_title_guard on public.profiles;
create constraint trigger warehouse_profile_title_guard
  after insert or update on public.profiles
  deferrable initially deferred
  for each row execute function public.warehouse_title_guard();

drop trigger if exists warehouse_profile_titles_guard on public.profile_titles;
create constraint trigger warehouse_profile_titles_guard
  after insert or update or delete on public.profile_titles
  deferrable initially deferred
  for each row execute function public.warehouse_title_guard();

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

notify pgrst, 'reload schema';
