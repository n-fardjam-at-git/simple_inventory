update public.shipment_priorities
set name = 'Rush 1st'
where name = 'Rush 1';

update public.shipment_priorities
set name = 'Rush 2nd'
where name = 'Rush 2';

notify pgrst, 'reload schema';
