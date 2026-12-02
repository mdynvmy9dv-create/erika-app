-- Empty by default. Only the staging service may provision an Erika archive trial.
create table public.erika_weight_pilot (
  id boolean primary key default true check (id),
  archive_locator text not null check (archive_locator ~ '^[a-zA-Z0-9]{16,96}$'),
  enabled boolean not null default false
);
alter table public.erika_weight_pilot enable row level security;
revoke all on public.erika_weight_pilot from public, anon, authenticated;
grant select on public.erika_weight_pilot to service_role;
