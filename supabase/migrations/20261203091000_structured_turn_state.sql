create or replace function public.erika_admit_peer_turn() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.thread not in ('peer','erika-mia','bella-mia','erika-bella') then return new; end if;
  -- Lock the same revision row used by the reply commit so admissions serialize.
  update public.erika_conversation_revisions set version=version+1 where thread=new.thread;
  if exists (select 1 from public.erika_social_turns where thread=new.thread and status='pending')
     or (select count(*) from public.erika_social_turns where thread=new.thread
         and created_at > public.erika_affect_clock()-interval '1 day') >= 20
  then raise exception 'Peer turn limit reached'; end if;
  new.initiated_by_character := true;
  new.created_at := public.erika_affect_clock();
  return new;
end;
$$;

alter table public.erika_thread_intentions add column summary text, add column fulfilled_at timestamptz;
alter table public.erika_thread_intentions alter column expires_at set default (public.erika_affect_clock()+interval '72 hours');

create or replace function public.erika_capture_thread_emotion() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 scope text; actor text; target text;
 packet jsonb := coalesce(nullif(current_setting('erika.turn_state',true),'')::jsonb,'{}');
 a jsonb := packet->'affect'; i jsonb := packet->'intention';
 stamp timestamptz := public.erika_affect_clock();
begin
 if tg_table_name='messages' then
   if new.conversation_id<>'main' or new.role<>'assistant' or new.type<>'text'
      or coalesce(new.metadata->>'erika_source_id','') not like 'direct-assistant:%' then return new; end if;
   scope:='main'; actor:='erika'; target:='alex';
 else
   if new.status<>'done' or new.reply is null then return new; end if;
   if tg_op='UPDATE' then if old.status='done' then return new; end if; end if;
   scope:=new.thread; actor:=lower(new.speaker); target:=coalesce(new.author,'alex');
 end if;
 if actor=target or not exists(select 1 from public.erika_conversation_members where thread_id=scope and participant=target) then return new; end if;
 if a->>'kind' in ('jealousy','anger','happiness','love','frustration','hurt','warmth')
    and a->>'intensity' ~ '^[0-9]{1,3}$' and (a->>'intensity')::integer between 1 and 100 then
   insert into public.erika_thread_emotions values(scope,actor,target,a->>'kind',(a->>'intensity')::integer,stamp)
   on conflict(thread_id,character_id,counterpart,emotion) do update set intensity=excluded.intensity,updated_at=stamp;
 end if;
 update public.erika_thread_intentions set state='expired'
 where thread_id=scope and character_id=actor and counterpart=target and state in ('active','stalled') and expires_at<=stamp;
 if i->>'action'='open' and length(trim(i->>'summary')) between 1 and 240 then
   insert into public.erika_thread_intentions(thread_id,character_id,counterpart,kind,state,expires_at,summary)
   values(scope,actor,target,'want','active',stamp+interval '72 hours',trim(i->>'summary'))
   on conflict(thread_id,character_id,counterpart,kind) do update set state='active',expires_at=excluded.expires_at,summary=excluded.summary,fulfilled_at=null;
 elsif i->>'action' in ('fulfill','stall') then
   update public.erika_thread_intentions set state=case when i->>'action'='fulfill' then 'fulfilled' else 'stalled' end,
     fulfilled_at=case when i->>'action'='fulfill' then stamp else null end
   where thread_id=scope and character_id=actor and counterpart=target and state in ('active','stalled')
     and (coalesce(i->>'summary','')='' or summary=i->>'summary');
 end if;
 return new;
end;
$$;

create or replace function public.erika_read_thread_emotions(scope text,actor text,target text)
returns table(emotion text,intensity integer) language sql volatile security invoker set search_path='' as $$
 select e.emotion,e.intensity-floor(greatest(0,extract(epoch from public.erika_affect_clock()-e.updated_at))/3600)::integer
 from public.erika_thread_emotions e
 where e.thread_id=scope and e.character_id=actor and e.counterpart=target
 and e.intensity>floor(greatest(0,extract(epoch from public.erika_affect_clock()-e.updated_at))/3600)::integer
 order by 2 desc,1;
$$;

alter table public.erika_peer_memories add column created_at timestamptz not null default public.erika_affect_clock(),
 add column direct_message_id bigint references public.messages(id);
alter table public.erika_peer_memories alter column turn_id drop not null;
alter table public.erika_peer_memories add constraint erika_peer_memory_origin_check
 check ((thread_id='main' and direct_message_id is not null and turn_id is null) or
 (thread_id<>'main' and turn_id is not null and direct_message_id is null));
alter table public.erika_peer_disclosures add column outcome text not null default 'permitted' check(outcome in ('permitted','denied','withheld'));
alter table public.erika_peer_disclosures drop constraint erika_peer_disclosures_learned_from_receiving_thread_id_key;

create or replace function public.erika_disclose_peer_memory(origin uuid,source_character text,destination text)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved uuid; result text;
begin
 select case when m.character_id<>source_character or m.superseded_at is not null or m.thread_id=destination then 'denied' when m.confidential then 'withheld' else 'permitted' end into result
 from public.erika_peer_memories m where m.id=origin
 and exists(select 1 from public.erika_conversation_members r where r.thread_id=destination and r.participant=source_character);
 if not found then return null; end if;
 insert into public.erika_peer_disclosures(learned_from,source_character,receiving_thread_id,outcome,created_at)
 values(origin,source_character,destination,result,public.erika_affect_clock()) returning id into saved;
 return case when result='permitted' then saved else null end;
end;
$$;

create or replace function public.erika_read_peer_memory(requested_thread text,viewer text)
returns table(recollection text,learned_from uuid) language sql stable security invoker set search_path='' as $$
 select visible.recollection,visible.learned_from
 from public.erika_conversation_members member
 cross join lateral (
   select m.recollection,null::uuid as learned_from,m.created_at from public.erika_peer_memories m
   where m.thread_id=member.thread_id and m.character_id=member.participant and m.superseded_at is null
   union
   select m.recollection,d.learned_from,m.created_at from public.erika_peer_disclosures d
   join public.erika_peer_memories m on m.id=d.learned_from
   where d.receiving_thread_id=member.thread_id and d.outcome='permitted' and not m.confidential and m.superseded_at is null
 ) visible where member.thread_id=requested_thread and member.participant=viewer
 order by visible.created_at desc;
$$;

-- Deliberately conservative: only an entire explicitly shareable utterance is eligible.
create function public.erika_explicit_share_permission(body text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select coalesce(length(body)<=620 and body ~* '^you can (share|tell (everyone|the others))[: ]+[^.!?]+[.!?]?$'
   and body !~* '(private|secret|confidential|don.t tell|between us|keep.*quiet)',false);
$$;

create function public.erika_peer_disclosure_candidates(scope text,actor text)
returns table(id uuid,confidential boolean) language sql stable security invoker set search_path='' as $$
 select m.id,m.confidential from public.erika_peer_memories m
 where m.character_id=actor and m.thread_id<>scope and m.superseded_at is null
 and exists(select 1 from public.erika_conversation_members r where r.thread_id=scope and r.participant=actor)
 and not exists(select 1 from public.erika_peer_disclosures d where d.learned_from=m.id and d.receiving_thread_id=scope and d.source_character=actor)
 order by m.created_at desc limit 5;
$$;
revoke all on function public.erika_peer_disclosure_candidates(text,text) from public,anon,authenticated;
grant execute on function public.erika_peer_disclosure_candidates(text,text) to service_role;

create or replace function public.erika_capture_peer_memory() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.thread in ('peer','erika-mia','bella-mia','erika-bella','bella','mia')
    and old.status='pending' and new.status='done' then
   insert into public.erika_peer_memories(thread_id,character_id,turn_id,recollection,confidential)
   values(new.thread,lower(new.speaker),new.id,left(new.message,620),not public.erika_explicit_share_permission(new.message));
 end if;
 return new;
end;
$$;

create function public.erika_capture_direct_peer_memory() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.conversation_id='main' and new.role='user' and new.type='text' and length(new.text)>0 then
   insert into public.erika_peer_memories(thread_id,character_id,direct_message_id,recollection,confidential)
   values('main','erika',new.id,left(new.text,620),not public.erika_explicit_share_permission(new.text));
 end if;
 return new;
end;
$$;
create trigger erika_direct_peer_memory after insert on public.messages
for each row execute function public.erika_capture_direct_peer_memory();

create function public.erika_finish_direct_continuity(lease_key uuid,expected bigint,body text,outfit_text text,reaction text,coping_style text,turn_state jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 perform set_config('erika.turn_state',coalesce(turn_state,'{}'::jsonb)::text,true);
 return public.erika_finish_direct_continuity(lease_key,expected,body,outfit_text,reaction,coping_style);
end;
$$;
revoke all on function public.erika_finish_direct_continuity(uuid,bigint,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.erika_finish_direct_continuity(uuid,bigint,text,text,text,text,jsonb) to service_role;

create function public.erika_finish_direct_milestone(lease_key uuid,expected bigint,body text,outfit_text text,reaction text,coping_style text,milestone uuid,turn_state jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 perform set_config('erika.turn_state',coalesce(turn_state,'{}'::jsonb)::text,true);
 return public.erika_finish_direct_milestone(lease_key,expected,body,outfit_text,reaction,coping_style,milestone);
end;
$$;
revoke all on function public.erika_finish_direct_milestone(uuid,bigint,text,text,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.erika_finish_direct_milestone(uuid,bigint,text,text,text,text,uuid,jsonb) to service_role;

create function public.erika_finish_social_revision(turn_id uuid,owned_lease timestamptz,expected bigint,body text,recollections jsonb,turn_state jsonb) returns setof public.erika_social_turns
language plpgsql security invoker set search_path='' as $$
begin
 perform set_config('erika.turn_state',coalesce(turn_state,'{}'::jsonb)::text,true);
 return query select * from public.erika_finish_social_revision(turn_id,owned_lease,expected,body,recollections);
end;
$$;
revoke all on function public.erika_finish_social_revision(uuid,timestamptz,bigint,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.erika_finish_social_revision(uuid,timestamptz,bigint,text,jsonb,jsonb) to service_role;

create function public.erika_finish_social_continuity(turn_id uuid,owned_lease timestamptz,expected bigint,body text,recollections jsonb,reaction text,coping_style text,turn_state jsonb) returns setof public.erika_social_turns
language plpgsql security invoker set search_path='' as $$
begin
 perform set_config('erika.turn_state',coalesce(turn_state,'{}'::jsonb)::text,true);
 return query select * from public.erika_finish_social_continuity(turn_id,owned_lease,expected,body,recollections,reaction,coping_style);
end;
$$;
revoke all on function public.erika_finish_social_continuity(uuid,timestamptz,bigint,text,jsonb,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.erika_finish_social_continuity(uuid,timestamptz,bigint,text,jsonb,text,text,jsonb) to service_role;

create function public.erika_finish_social_milestone(turn_id uuid,owned_lease timestamptz,expected bigint,body text,recollections jsonb,reaction text,coping_style text,milestone uuid,turn_state jsonb) returns setof public.erika_social_turns
language plpgsql security invoker set search_path='' as $$
begin
 perform set_config('erika.turn_state',coalesce(turn_state,'{}'::jsonb)::text,true);
 return query select * from public.erika_finish_social_milestone(turn_id,owned_lease,expected,body,recollections,reaction,coping_style,milestone);
end;
$$;
revoke all on function public.erika_finish_social_milestone(uuid,timestamptz,bigint,text,jsonb,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.erika_finish_social_milestone(uuid,timestamptz,bigint,text,jsonb,text,text,uuid,jsonb) to service_role;
