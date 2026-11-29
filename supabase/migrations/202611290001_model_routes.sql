create table public.erika_model_routes (
  task text primary key check (task in ('direct','background','social','memory')),
  provider text not null,
  model text not null check (length(trim(model)) between 1 and 200)
);
alter table public.erika_model_routes enable row level security;
revoke all on public.erika_model_routes from public, anon, authenticated;
grant select, insert, update on public.erika_model_routes to service_role;
