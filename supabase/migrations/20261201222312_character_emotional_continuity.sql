create table public.erika_character_affect (
  character_id text not null check (character_id in ('erika','bella','mia')),
  scope text not null check (scope in ('private','group','activity')),
  source_type text not null check (source_type in ('direct_reply','social_reply','activity')),
  source_key text not null,
  emotion text check (emotion in ('warm','amused','curious','concerned','frustrated','hurt','relieved','calm')),
  coping text check (coping in ('reflect','reassure','seek_clarity','take_space','use_humor')),
  observed_at timestamptz not null default clock_timestamp(),
  primary key (character_id,source_type,source_key),
  check (emotion is not null or coping is not null or source_type='activity')
);
create index erika_affect_context on public.erika_character_affect(character_id,scope,observed_at desc);
alter table public.erika_character_affect enable row level security;
revoke all on public.erika_character_affect from public,anon,authenticated;
grant select,insert on public.erika_character_affect to service_role;

create table public.erika_character_beliefs (
  character_id text not null check (character_id in ('erika','bella','mia')),
  scope text not null check (scope in ('private','group')),
  topic text not null check (char_length(topic) between 2 and 70),
  stance text not null check (stance in ('likes','dislikes','prefers')),
  confidence numeric(3,2) not null check (confidence between 0 and 1),
  source_type text not null check (source_type in ('direct_message','social_message')),
  source_key text not null,
  observed_at timestamptz not null default clock_timestamp(),
  primary key (character_id,scope,topic)
);
create index erika_belief_context on public.erika_character_beliefs(character_id,scope,observed_at desc);
alter table public.erika_character_beliefs enable row level security;
revoke all on public.erika_character_beliefs from public,anon,authenticated;
grant select,insert,update on public.erika_character_beliefs to service_role;

-- Only short, standalone self-reports support belief updates in this release.
-- The source row retains the evidence. Store only its ID and normalized claim here.
create function public.erika_record_reported_preference(
  person text,audience text,origin text,reference text,utterance text
) returns void language plpgsql security invoker set search_path='' as $$
declare parts text[];
begin
  parts:=regexp_match(lower(trim(utterance)),
    '^i (?:actually )?(like|love|prefer|dislike|hate|don''t like|do not like) ([a-z][a-z -]{1,69})[.]?$');
  if parts is null or parts[2] ~ '(^| )(if|unless|would|could|might|maybe|should|or|but|when|because|pretend|imagine|probably|said)( |$)' then
    return;
  end if;
  insert into public.erika_character_beliefs(character_id,scope,topic,stance,confidence,source_type,source_key)
    values(person,audience,trim(regexp_replace(parts[2],' +',' ','g')),
      case when parts[1]='prefer' then 'prefers' when parts[1] in ('like','love') then 'likes' else 'dislikes' end,
      .80,origin,reference)
  on conflict (character_id,scope,topic) do update set
    stance=excluded.stance,confidence=excluded.confidence,source_type=excluded.source_type,
    source_key=excluded.source_key,observed_at=excluded.observed_at;
end;
$$;

create function public.erika_read_continuity(person text,audience text,search_text text)
returns jsonb language sql stable security invoker set search_path='' as $$
  with scopes as (
    select case audience when 'group' then array['group']
      when 'private' then array['private','group','activity'] when 'activity' then array['activity'] else array[]::text[] end as allowed
  ), recent as (
    select emotion,coping,scope,observed_at,source_type
      from scopes,public.erika_character_affect a
      where a.character_id=person and a.scope=any(scopes.allowed) and a.observed_at>=now()-interval '24 hours'
      order by observed_at desc limit 12
  ), patterns as (
    select distinct on ((observed_at at time zone 'UTC')::date,coping)
      emotion,coping,scope,observed_at,source_type
      from scopes,public.erika_character_affect a
      where a.character_id=person and a.scope=any(scopes.allowed)
        and a.observed_at>=now()-interval '30 days' and (a.coping is not null or a.source_type='activity')
      order by (observed_at at time zone 'UTC')::date desc,coping,observed_at desc limit 64
  ), relevant as (
    select topic,stance,confidence,scope
      from scopes,public.erika_character_beliefs b
      where b.character_id=person and b.scope=any(scopes.allowed) and b.observed_at>=now()-interval '180 days'
        and (strpos(' '||regexp_replace(lower(left(search_text,1600)),'[^a-z -]',' ','g')||' ',' '||b.topic||' ')>0
          or lower(left(search_text,1600)) ~ '(what do i (like|prefer)|my preferences)')
      order by observed_at desc limit 3
  )
  select jsonb_build_object('signals',coalesce((select jsonb_agg(to_jsonb(recent)) from recent),'[]'::jsonb),
    'patterns',coalesce((select jsonb_agg(to_jsonb(patterns)) from patterns),'[]'::jsonb),
    'beliefs',coalesce((select jsonb_agg(to_jsonb(relevant)) from relevant),'[]'::jsonb));
$$;

-- Reuse the existing lease/revision transaction and derive all provenance from its committed source.
create function public.erika_finish_direct_continuity(
  lease_key uuid,expected bigint,body text,outfit_text text,reaction text,coping_style text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare item public.erika_direct_reply_queue%rowtype; evidence record;
begin
  select * into item from public.erika_direct_reply_queue where lease=lease_key;
  if not found or not public.erika_finish_queued_direct(lease_key,expected,body,outfit_text) then return false; end if;
  -- The reply remains authoritative if this optional enrichment fails.
  begin
    if reaction is not null or coping_style is not null then
      insert into public.erika_character_affect(character_id,scope,source_type,source_key,emotion,coping)
        values('erika','private','direct_reply',item.request_id::text,reaction,coping_style) on conflict do nothing;
    end if;
    for evidence in
      select m.id,m.text from public.messages m
      where m.conversation_id='main' and m.role='user' and m.type='text'
        and m.id between item.first_message_id and (
          select latest.id from public.messages latest
            where latest.conversation_id='main' and latest.role='user' and latest.type='text'
            order by latest.id desc limit 1)
      order by m.id limit 100
    loop
      perform public.erika_record_reported_preference('erika','private','direct_message',evidence.id::text,evidence.text);
    end loop;
  exception when check_violation or string_data_right_truncation then null;
  end;
  return true;
end;
$$;

create function public.erika_finish_social_continuity(
  turn_id uuid,owned_lease timestamptz,expected bigint,body text,recollections jsonb,reaction text,coping_style text
) returns setof public.erika_social_turns language plpgsql security invoker set search_path='' as $$
declare saved public.erika_social_turns%rowtype; audience text; person text;
begin
  select * into saved from public.erika_finish_social_revision(turn_id,owned_lease,expected,body,recollections);
  if not found then return; end if;
  person:=lower(saved.speaker);
  audience:=case when saved.thread='group' then 'group' else 'private' end;
  if person=any(array['erika','bella','mia']) and (audience='group' or person=saved.thread) then
    begin
      if reaction is not null or coping_style is not null then
        insert into public.erika_character_affect(character_id,scope,source_type,source_key,emotion,coping)
          values(person,audience,'social_reply',saved.id::text,reaction,coping_style) on conflict do nothing;
      end if;
      if not coalesce(saved.initiated_by_character,false) then
        perform public.erika_record_reported_preference(person,audience,'social_message',saved.id::text,saved.message);
      end if;
    exception when check_violation or string_data_right_truncation then null;
    end;
  end if;
  return next saved;
end;
$$;

create function public.erika_record_activity_continuity()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.source_key !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return new; end if;
  if exists (
      select 1 from (select * from public.erika_world_revisions where id=new.source_key::uuid
        order by revision desc limit 1) w
      where w.kind='activity' and w.state='completed' and w.source like 'Completed room session:%'
        and new.character_id=any(w.participants) and new.character_id=any(w.audience)
    ) then
    insert into public.erika_character_affect(character_id,scope,source_type,source_key)
      values(new.character_id,'activity','activity',new.source_key) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger erika_activity_continuity after insert on public.erika_character_memories
for each row when (new.source_type='experience' and new.fingerprint='validated-completion')
execute function public.erika_record_activity_continuity();

revoke all on function public.erika_record_reported_preference(text,text,text,text,text),
  public.erika_read_continuity(text,text,text),public.erika_finish_direct_continuity(uuid,bigint,text,text,text,text),
  public.erika_finish_social_continuity(uuid,timestamptz,bigint,text,jsonb,text,text),public.erika_record_activity_continuity()
  from public,anon,authenticated;
grant execute on function public.erika_record_reported_preference(text,text,text,text,text),
  public.erika_read_continuity(text,text,text),public.erika_finish_direct_continuity(uuid,bigint,text,text,text,text),
  public.erika_finish_social_continuity(uuid,timestamptz,bigint,text,jsonb,text,text),public.erika_record_activity_continuity()
  to service_role;
