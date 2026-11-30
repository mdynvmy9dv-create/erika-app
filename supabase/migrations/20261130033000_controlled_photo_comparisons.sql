alter table public.erika_requested_photos add column comparison_label text; alter table public.erika_delivery_settings add column auto_requested_photos boolean not null default false;
