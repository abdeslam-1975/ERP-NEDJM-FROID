-- The establishment charter is readable with the rest of Juridique.
-- Marking it seen keeps it open; a new catalogue key would stay closed until a review.

insert into public.sys_ui_catalog_seen (item_key)
values ('rh.legal_cadre')
on conflict (item_key) do nothing;
