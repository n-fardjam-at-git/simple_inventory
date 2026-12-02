create table public.staff_titles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40)
);

create unique index staff_titles_name_lower on public.staff_titles (lower(btrim(name)));

insert into public.staff_titles (name)
select seed.name
from (values ('Picker'), ('Checker'), ('Front Desk')) as seed(name)
where not exists (
  select 1
  from public.staff_titles t
  where lower(btrim(t.name)) = lower(seed.name)
);

alter table public.profiles
  add column title_id uuid references public.staff_titles (id);

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'title'
      and data_type = 'text'
  ) then
    insert into public.staff_titles (name)
    select distinct initcap(btrim(title))
    from public.profiles
    where title is not null
      and btrim(title) <> ''
      and not exists (
        select 1
        from public.staff_titles t
        where lower(btrim(t.name)) = lower(initcap(btrim(profiles.title)))
      );

    update public.profiles p
    set title_id = t.id
    from public.staff_titles t
    where p.title is not null
      and btrim(p.title) <> ''
      and lower(btrim(t.name)) = lower(initcap(btrim(p.title)));

    alter table public.profiles drop constraint if exists profiles_title_len;
    alter table public.profiles drop column title;
  end if;
end $$;

alter table public.staff_titles enable row level security;

create policy staff_titles_read on public.staff_titles
  for select to authenticated
  using (
    public.is_admin()
    or public.current_role() = 'sales_rep'
    or public.can_view('shipping')
  );

create policy staff_titles_write on public.staff_titles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update, delete on public.staff_titles to authenticated;

notify pgrst, 'reload schema';
