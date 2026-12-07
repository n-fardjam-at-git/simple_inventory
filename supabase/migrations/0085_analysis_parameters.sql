-- The numbers the Sales analysis reorder columns use. One row per parameter.
-- `value` is in use. `default_value` is what Reset to defaults puts back.

create table if not exists public.analysis_parameters (
  key text primary key,
  label text not null,
  description text not null default '',
  value int not null,
  default_value int not null,
  min_value int not null default 0,
  sort_order int not null default 0,
  constraint analysis_parameters_value_range check (value between min_value and 365),
  constraint analysis_parameters_default_range check (default_value between min_value and 365)
);

insert into public.analysis_parameters (key, label, description, value, default_value, min_value, sort_order)
values
  (
    'lead_days',
    'Lead time',
    'Days from placing a cutting to the goods arriving.',
    90, 90, 1, 1
  ),
  (
    'buffer_days',
    'Buffer',
    'Stock should not fall below this many days of sales.',
    21, 21, 0, 2
  ),
  (
    'buy_days',
    'Open to buy',
    'A new buy covers this many days of sales.',
    110, 110, 1, 3
  )
on conflict (key) do nothing;

alter table public.analysis_parameters enable row level security;

drop policy if exists analysis_parameters_read on public.analysis_parameters;
create policy analysis_parameters_read on public.analysis_parameters
  for select to authenticated
  using (public.is_admin());

drop policy if exists analysis_parameters_update on public.analysis_parameters;
create policy analysis_parameters_update on public.analysis_parameters
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, update on public.analysis_parameters to authenticated;

-- Puts every value back to its default. Row security keeps this to admin.
create or replace function public.reset_analysis_parameters()
returns void
language sql
security invoker
set search_path = public
as $$
  update public.analysis_parameters
  set value = default_value
  where value <> default_value;
$$;

revoke all on function public.reset_analysis_parameters() from public;
grant execute on function public.reset_analysis_parameters() to authenticated;

notify pgrst, 'reload schema';
