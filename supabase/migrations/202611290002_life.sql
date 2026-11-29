create table public.erika_life_events (
  day date not null,
  task text not null check (task in ('background','social','memory')),
  status text not null default 'running' check(status in ('running','done','failed')),
  created_at timestamptz not null default now(),
  content jsonb,
  primary key(day, task),
  check ((status = 'done') = (content is not null))
);
alter table public.erika_life_events enable row level security;
revoke all on public.erika_life_events from public, anon, authenticated;
grant select, insert, update on public.erika_life_events to service_role;
