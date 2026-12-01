create table public.erika_photography_engine_revisions (
  id bigint generated always as identity primary key,
  label text not null check (char_length(label) between 1 and 100),
  config jsonb not null check (jsonb_typeof(config)='object'),
  created_at timestamptz not null default now()
);

create table public.erika_photography_engine_state (
  id integer primary key check (id=1),
  active_revision bigint references public.erika_photography_engine_revisions(id)
);

insert into public.erika_photography_engine_state(id) values (1);
alter table public.erika_photography_engine_revisions enable row level security;
alter table public.erika_photography_engine_state enable row level security;
revoke all on public.erika_photography_engine_revisions,public.erika_photography_engine_state from public,anon,authenticated;
grant select,insert on public.erika_photography_engine_revisions to service_role;
grant select,update on public.erika_photography_engine_state to service_role;
grant usage,select on sequence public.erika_photography_engine_revisions_id_seq to service_role;
