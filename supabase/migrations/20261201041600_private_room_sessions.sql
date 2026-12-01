create table public.erika_room_sessions (
  id uuid primary key default gen_random_uuid(),
  environment_id text not null references public.erika_visual_environments(id),
  participants text[] not null check (cardinality(participants) between 1 and 3 and participants <@ array['erika','bella','mia']::text[]),
  activity text not null check (char_length(activity) between 1 and 180),
  started_at timestamptz not null default now(),
  ended_at timestamptz check (ended_at >= started_at)
);
create unique index erika_room_one_active on public.erika_room_sessions ((true)) where ended_at is null;
alter table public.erika_room_sessions enable row level security;
revoke all on public.erika_room_sessions from public, anon, authenticated;
grant select,insert,update on public.erika_room_sessions to service_role;
