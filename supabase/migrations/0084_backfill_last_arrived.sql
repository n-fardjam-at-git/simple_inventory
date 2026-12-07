-- Test baseline for merchandise that already has stock. Last arrived is a date
-- in the past. Stock level is twice the on-hand total, so Gone is the quantity
-- on hand and the weekly rate shows. A product whose stock level is already
-- above on hand is left alone. Running this again raises one that still matches
-- on hand, and keeps a date that is already set.

update public.products p
set
  last_arrived = coalesce(
    p.last_arrived,
    date '2026-06-01' + (abs(hashtext(p.id::text)) % 150)
  ),
  stock_level = hand.on_hand * 2
from (
  select product_id, sum(qty_on_hand)::int as on_hand
  from public.inventory
  group by product_id
  having sum(qty_on_hand) > 0
) hand
where p.id = hand.product_id
  and p.type = 1
  and (
    p.last_arrived is null
    or p.stock_level is null
    or p.stock_level = hand.on_hand
  );
