create table public.erika_world_revisions (
  id uuid not null,
  revision integer not null check(revision>0),
  kind text not null check(kind in ('fact','location','event','activity','relationship','experience','possession','commitment','project','goal')),
  title text not null check(char_length(title) between 1 and 140),
  detail text not null check(char_length(detail)<=1200),
  state text not null check(state in ('proposed','confirmed','current','completed','canceled','missed')),
  audience text[] not null check(cardinality(audience) between 1 and 4 and audience <@ array['alex','erika','bella','mia']::text[]),
  participants text[] not null default '{}' check(participants <@ array['alex','erika','bella','mia']::text[]),
  starts_at timestamptz,
  ends_at timestamptz,
  source text not null check(char_length(source) between 1 and 200),
  recorded_at timestamptz not null default now(),
  primary key(id,revision),
  check(ends_at is null or starts_at is not null and ends_at>=starts_at)
);
alter table public.erika_world_revisions enable row level security;
revoke all on public.erika_world_revisions from public,anon,authenticated;
grant select,insert on public.erika_world_revisions to service_role;

create view public.erika_world_current with(security_invoker=true) as
select distinct on(id) * from public.erika_world_revisions order by id,revision desc;
revoke all on public.erika_world_current from public,anon,authenticated;
grant select on public.erika_world_current to service_role;

create function public.erika_world_append(entry jsonb,expected integer)
returns setof public.erika_world_revisions language plpgsql security invoker set search_path='' as $$
declare key uuid := (entry->>'id')::uuid;
existing integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(key::text)::bigint);
  select coalesce(max(revision),0) into existing from public.erika_world_revisions where id=key;
  if existing<>expected then return; end if;
  return query insert into public.erika_world_revisions
    (id,revision,kind,title,detail,state,audience,participants,starts_at,ends_at,source)
    values(key,existing+1,entry->>'kind',entry->>'title',entry->>'detail',entry->>'state',
      array(select jsonb_array_elements_text(entry->'audience')),
      array(select jsonb_array_elements_text(entry->'participants')),
      (entry->>'starts_at')::timestamptz,(entry->>'ends_at')::timestamptz,entry->>'source')
    returning *;
end;
$$;
revoke all on function public.erika_world_append(jsonb,integer) from public,anon,authenticated;
grant execute on function public.erika_world_append(jsonb,integer) to service_role;
