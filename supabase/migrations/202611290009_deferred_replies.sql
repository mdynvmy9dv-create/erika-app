create table public.erika_deferred_replies (
  day date primary key,
  due_at timestamptz not null,
  status text not null default 'pending' check(status in ('pending','running','done','failed')),
  attempts integer not null default 0 check(attempts between 0 and 2),
  lease timestamptz,
  request text not null check(length(request) between 1 and 3000)
);
alter table public.erika_deferred_replies enable row level security;
revoke all on public.erika_deferred_replies from public, anon, authenticated;
grant select, insert, update on public.erika_deferred_replies to service_role;
