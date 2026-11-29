alter table public.erika_world_revisions
  add column organizer text check (organizer in ('alex','erika','bella','mia')),
  add column rsvps jsonb not null default '{}'::jsonb check (jsonb_typeof(rsvps)='object'),
  add column repeat_interval text check (repeat_interval in ('daily','weekly')),
  add column occurrence_of uuid,
  add column action text check (action='send_follow_up'),
  add column photo_paths text[] not null default '{}' check(cardinality(photo_paths)<=20);

create or replace view public.erika_world_current with(security_invoker=true) as
select distinct on(id) * from public.erika_world_revisions order by id,revision desc;

create or replace function public.erika_world_append(entry jsonb,expected integer)
returns setof public.erika_world_revisions language plpgsql security invoker set search_path='' as $$
declare key uuid := (entry->>'id')::uuid;
existing integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(key::text)::bigint);
  select coalesce(max(revision),0) into existing from public.erika_world_revisions where id=key;
  if existing<>expected then return; end if;
  return query insert into public.erika_world_revisions
    (id,revision,kind,title,detail,state,audience,participants,starts_at,ends_at,source,organizer,rsvps,repeat_interval,occurrence_of,action,photo_paths)
    values(key,existing+1,entry->>'kind',entry->>'title',entry->>'detail',entry->>'state',
      array(select jsonb_array_elements_text(entry->'audience')),
      array(select jsonb_array_elements_text(entry->'participants')),
      (entry->>'starts_at')::timestamptz,(entry->>'ends_at')::timestamptz,entry->>'source',
      entry->>'organizer',coalesce(entry->'rsvps','{}'::jsonb),entry->>'repeat_interval',
      (entry->>'occurrence_of')::uuid,entry->>'action',
      array(select jsonb_array_elements_text(entry->'photo_paths')))
    returning *;
end;
$$;

alter table public.erika_social_turns add column initiated_by_character boolean not null default false;
