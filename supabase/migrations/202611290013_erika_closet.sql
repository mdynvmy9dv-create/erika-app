create table public.erika_closet (
  id smallint primary key check (id = 1),
  revision integer not null default 0,
  catalog jsonb not null check (jsonb_typeof(catalog) = 'object'),
  current_outfit jsonb check (jsonb_typeof(current_outfit) = 'object')
);
alter table public.erika_closet enable row level security;
revoke all on public.erika_closet from public, anon, authenticated;
grant select, insert, update on public.erika_closet to service_role;
