create table public.erika_profile (
  id integer primary key check (id = 1),
  identity text not null check (char_length(identity) between 1 and 1000),
  relationships text not null check (char_length(relationships) between 1 and 1200),
  interests text not null check (char_length(interests) between 1 and 1000)
);
alter table public.erika_profile enable row level security;
revoke all on public.erika_profile from public, anon, authenticated;
grant select, insert, update on public.erika_profile to service_role;
