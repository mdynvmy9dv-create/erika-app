create function public.erika_open_world_room(room_id uuid, place text, people text[], room_activity text)
returns setof public.erika_room_sessions
language plpgsql security invoker set search_path='' as $$
declare present_at timestamptz := clock_timestamp();
begin
  perform pg_catalog.pg_advisory_xact_lock(842112);
  if exists(select 1 from public.erika_room_sessions where ended_at is null) then return; end if;
  if cardinality(people) <> (select count(distinct p) from unnest(people) as p) then return; end if;
  if exists (
    select 1 from public.erika_world_current w
    where w.kind in ('activity','event','commitment')
      and w.state in ('confirmed','current') and w.starts_at <= present_at and w.ends_at > present_at
      and exists (select 1 from unnest(people) p where p=any(w.participants) and p=any(w.audience))
  ) then return; end if;
  return query insert into public.erika_room_sessions(id,environment_id,participants,activity,started_at)
    values(room_id,place,people,room_activity,present_at)
    on conflict (id) do nothing returning *;
end;
$$;
revoke all on function public.erika_open_world_room(uuid,text,text[],text) from public,anon,authenticated;
grant execute on function public.erika_open_world_room(uuid,text,text[],text) to service_role;

-- Serialize confirmed schedules and room starts. The existing append RPC checks
-- the record revision and performs the write in this same transaction.
create function public.erika_confirm_world_schedule(entry jsonb,expected integer)
returns setof public.erika_world_revisions
language plpgsql security invoker set search_path='' as $$
declare requested_start timestamptz := (entry->>'starts_at')::timestamptz;
  requested_end timestamptz := (entry->>'ends_at')::timestamptz;
  people text[] := array(select jsonb_array_elements_text(entry->'participants'));
begin
  perform pg_catalog.pg_advisory_xact_lock(842112);
  if entry->>'state' <> 'confirmed' or requested_start is null or requested_end <= requested_start then return; end if;
  if requested_end is not null and exists (
    select 1 from public.erika_world_current w
    where w.id <> (entry->>'id')::uuid and w.state in ('confirmed','current')
      and w.kind in ('activity','event','commitment')
      and w.starts_at < requested_end and w.ends_at > requested_start
      and w.participants && people
  ) then return; end if;
  if requested_start<=clock_timestamp() and (requested_end is null or requested_end>clock_timestamp()) and exists (
    select 1 from public.erika_room_sessions r where r.ended_at is null and r.participants && people
  ) then return; end if;
  return query select * from public.erika_world_append(entry,expected);
end;
$$;
revoke all on function public.erika_confirm_world_schedule(jsonb,integer) from public,anon,authenticated;
grant execute on function public.erika_confirm_world_schedule(jsonb,integer) to service_role;

create function public.erika_guard_room_scene_change() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(842112);
  if exists (select 1 from public.erika_room_sessions
    where ended_at is null and 'erika'=any(participants)) then return null; end if;
  return new;
end;
$$;

create trigger erika_room_location_continuity
before update of location, top, bottom, underwear, shoes on public.erika_state
for each row when (
  old.location is distinct from new.location or old.top is distinct from new.top
  or old.bottom is distinct from new.bottom or old.underwear is distinct from new.underwear
  or old.shoes is distinct from new.shoes
)
execute function public.erika_guard_room_scene_change();

create trigger erika_room_outfit_continuity
before update of current_outfit on public.erika_closet
for each row when (old.current_outfit is distinct from new.current_outfit)
execute function public.erika_guard_room_scene_change();

revoke all on function public.erika_guard_room_scene_change() from public,anon,authenticated;
grant execute on function public.erika_guard_room_scene_change() to service_role;
