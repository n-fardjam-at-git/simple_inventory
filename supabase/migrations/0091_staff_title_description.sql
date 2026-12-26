-- Each warehouse title can carry a short description of the job.

alter table public.staff_titles
  add column if not exists description text not null default '';

alter table public.staff_titles
  drop constraint if exists staff_titles_description_len;

alter table public.staff_titles
  add constraint staff_titles_description_len
  check (char_length(description) <= 120);

update public.staff_titles
set description = case lower(btrim(name))
  when 'front desk' then 'Takes orders at the front desk.'
  when 'customer service' then 'Helps customers with their orders.'
  when 'approver' then 'Approves customer orders.'
  when 'picker' then 'Picks goods for a customer shipment.'
  when 'checker' then 'Checks a picked shipment.'
  when 'shipping desk' then 'Prepares shipments to leave.'
  when 'accounting' then 'Ships boxed shipments and records the invoice.'
  else description
end
where description = '';

notify pgrst, 'reload schema';
