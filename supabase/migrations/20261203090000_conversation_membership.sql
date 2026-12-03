create table public.erika_conversation_threads (
  id text primary key,
  kind text not null check (kind in ('direct', 'group', 'peer'))
);

create table public.erika_conversation_members (
  thread_id text not null references public.erika_conversation_threads(id),
  participant text not null check (participant in ('alex', 'erika', 'bella', 'mia')),
  primary key (thread_id, participant)
);

insert into public.erika_conversation_threads (id, kind) values
  ('main', 'direct'), ('bella', 'direct'), ('mia', 'direct'), ('group', 'group'),
  ('peer', 'peer'), ('erika-mia', 'peer'), ('bella-mia', 'peer'), ('erika-bella', 'peer');

insert into public.erika_conversation_members (thread_id, participant) values
  ('main', 'alex'), ('main', 'erika'),
  ('bella', 'alex'), ('bella', 'bella'),
  ('mia', 'alex'), ('mia', 'mia'),
  ('group', 'alex'), ('group', 'erika'), ('group', 'bella'), ('group', 'mia'),
  ('peer', 'erika'), ('peer', 'bella'), ('peer', 'mia'),
  ('erika-mia', 'erika'), ('erika-mia', 'mia'),
  ('bella-mia', 'bella'), ('bella-mia', 'mia'),
  ('erika-bella', 'erika'), ('erika-bella', 'bella');

alter table public.erika_conversation_threads enable row level security;
alter table public.erika_conversation_members enable row level security;
revoke all on public.erika_conversation_threads, public.erika_conversation_members from anon, authenticated;
grant select on public.erika_conversation_threads, public.erika_conversation_members to service_role;
