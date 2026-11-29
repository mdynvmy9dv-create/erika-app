create table public.erika_social_turns (
  id uuid primary key,
  thread text not null check (thread in ('bella','mia','group')),
  speaker text not null check (speaker in ('Erika','Bella','Mia')),
  message text not null check (char_length(message) between 1 and 1600),
  reply text check (char_length(reply) between 1 and 1600),
  status text not null default 'pending' check (status in ('pending','done','failed')),
  created_at timestamptz not null default now(),
  check ((status = 'done') = (reply is not null)),
  check ((thread = 'bella' and speaker = 'Bella') or (thread = 'mia' and speaker = 'Mia') or thread = 'group')
);
create index erika_social_turns_recent on public.erika_social_turns(thread,created_at desc,id desc);
alter table public.erika_social_turns enable row level security;
revoke all on public.erika_social_turns from public, anon, authenticated;
grant select, insert, update on public.erika_social_turns to service_role;
