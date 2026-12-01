create function public.erika_close_scheduled_activity(activity_id uuid,expected integer)
returns text language plpgsql security invoker set search_path='' as $$
declare
  plan public.erika_world_revisions%rowtype;
  evidence uuid;
  outcome text;
  result integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(activity_id::text)::bigint);
  select * into plan from public.erika_world_revisions where id=activity_id order by revision desc limit 1;
  if not found or plan.revision<>expected or plan.kind<>'activity' or plan.state not in ('proposed','confirmed','current')
    or plan.starts_at is null or plan.ends_at is null or plan.ends_at>clock_timestamp()
    or cardinality(plan.participants)=0 or 'alex'=any(plan.participants) then return null; end if;
  select room.id into evidence from public.erika_room_sessions room
    where room.ended_at is not null and room.started_at>=plan.starts_at and room.started_at<plan.ends_at
      and room.participants @> plan.participants and lower(trim(room.activity))=lower(trim(plan.title))
    order by room.started_at desc limit 1;
  outcome:=case when evidence is null then 'missed' else 'completed' end;
  select revision into result from public.erika_world_append(to_jsonb(plan)||jsonb_build_object(
    'state',outcome,'source',case when evidence is null then 'Activity ended without recorded participation'
    else 'Completed room session:'||evidence end),expected);
  if result is null then return null; end if;
  if evidence is not null then
    insert into public.erika_character_memories(character_id,source_type,source_key,fingerprint,recollection)
    select person,'experience',activity_id::text,'validated-completion','Completed room activity: '||plan.title
      from unnest(plan.participants) as people(person)
      where person in ('erika','bella','mia') and person=any(plan.audience)
    on conflict do nothing;
  end if;
  return outcome;
end;
$$;
revoke all on function public.erika_close_scheduled_activity(uuid,integer) from public,anon,authenticated;
grant execute on function public.erika_close_scheduled_activity(uuid,integer) to service_role;
