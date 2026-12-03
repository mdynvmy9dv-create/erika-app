create table public.erika_thread_emotions (
 thread_id text not null,
 character_id text not null check(character_id <> 'alex'),
 counterpart text not null check(counterpart <> character_id),
 emotion text not null check(emotion in ('jealousy','anger','happiness','love','frustration','hurt','warmth')),
 intensity integer not null check(intensity between 1 and 100),
 updated_at timestamptz not null,
 primary key(thread_id,character_id,counterpart,emotion),
 foreign key(thread_id,character_id) references public.erika_conversation_members,
 foreign key(thread_id,counterpart) references public.erika_conversation_members
);
alter table public.erika_thread_emotions enable row level security;
revoke all on public.erika_thread_emotions from public,anon,authenticated;
grant select,insert,update on public.erika_thread_emotions to service_role;

create table public.erika_thread_intentions (
 thread_id text not null, character_id text not null, counterpart text not null,
 kind text not null check(kind in ('want','need')),
 state text not null check(state in ('active','fulfilled','stalled','expired')),
 expires_at timestamptz not null,
 primary key(thread_id,character_id,counterpart,kind),
 foreign key(thread_id,character_id) references public.erika_conversation_members,
 foreign key(thread_id,counterpart) references public.erika_conversation_members
);
alter table public.erika_thread_intentions enable row level security;
revoke all on public.erika_thread_intentions from public,anon,authenticated;
grant select,insert,update on public.erika_thread_intentions to service_role;

create function public.erika_read_thread_intentions(scope text,actor text,target text)
returns table(kind text,state text) language sql stable security invoker set search_path='' as $$
 select i.kind,case when i.state in ('active','stalled') and i.expires_at<=now() then 'expired' else i.state end
 from public.erika_thread_intentions i
 where i.thread_id=scope and i.character_id=actor and i.counterpart=target;
$$;
revoke all on function public.erika_read_thread_intentions(text,text,text) from public,anon,authenticated;
grant execute on function public.erika_read_thread_intentions(text,text,text) to service_role;

create function public.erika_capture_thread_emotion() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 scope text;
 actor text;
 target text;
 phrase text;
 signal text;
 stamp timestamptz := clock_timestamp();
begin
 if tg_table_name='messages' then
   if new.conversation_id is distinct from 'main' or new.role is distinct from 'assistant'
      or new.type is distinct from 'text' or coalesce(new.metadata->>'erika_source_id','') not like 'direct-assistant:%' then return new; end if;
   scope := 'main'; actor := 'erika'; target := 'alex'; phrase := new.text;
 else
   if new.status <> 'done' or new.reply is null then return new; end if;
   if tg_op='UPDATE' then
     if old.status='done' then return new; end if;
   end if;
   scope := new.thread; actor := lower(new.speaker); target := coalesce(new.author,'alex'); phrase := new.reply;
 end if;
 if not exists(select 1 from public.erika_conversation_members where thread_id=scope and participant=target)
    or target=actor then return new; end if;
 update public.erika_thread_intentions
 set state=case when expires_at<=stamp then 'expired'
                when lower(phrase) ~ '(^|[.!?] *)i (got what i wanted|got what i needed|feel reassured)' then 'fulfilled'
                when lower(phrase) ~ '(^|[.!?] *)i (have to work|have class|can.t right now)' then 'stalled'
                else state end
 where thread_id=scope and character_id=actor and counterpart=target and state in ('active','stalled');
 insert into public.erika_thread_intentions
 select scope,actor,target,k,'active',stamp+interval '1 day'
 from unnest(array['want','need']) k
 where lower(phrase) ~ ('(^|[.!?] *)i '||k||' (to |some |your )')
 on conflict(thread_id,character_id,counterpart,kind) do update
 set state='active',expires_at=excluded.expires_at;
 update public.erika_thread_emotions
 set intensity=greatest(1,intensity-5)
 where thread_id=scope and character_id=actor and counterpart=target;
 for signal in
   select emotion from (values
     ('jealousy','i (feel|am) jealous'),('anger','i (feel|am) angry'),
     ('happiness','i (feel|am) happy'),('love','i love you'),
     ('frustration','i (feel|am) frustrated'),('hurt','i (feel|am) hurt'),
     ('warmth','i (care about|appreciate) you')
   ) cues(emotion,pattern) where lower(phrase) ~ ('(^|[.!?] *)'||pattern||'([[:space:][:punct:]]|$)')
 loop
   insert into public.erika_thread_emotions values(scope,actor,target,signal,40,stamp)
   on conflict(thread_id,character_id,counterpart,emotion) do update
   set intensity=least(100,greatest(0,erika_thread_emotions.intensity-
     floor(extract(epoch from stamp-erika_thread_emotions.updated_at)/3600)::integer*2)+40),updated_at=stamp;
 end loop;
 return new;
end;
$$;
create trigger erika_thread_emotion_direct after insert on public.messages
for each row execute function public.erika_capture_thread_emotion();
create trigger erika_thread_emotion_social after insert or update of status on public.erika_social_turns
for each row execute function public.erika_capture_thread_emotion();

create function public.erika_read_thread_emotions(scope text, actor text, target text)
returns table(emotion text,intensity integer)
language sql stable security invoker set search_path='' as $$
 select e.emotion,e.intensity-floor(extract(epoch from now()-e.updated_at)/3600)::integer*2
 from public.erika_thread_emotions e
 where e.thread_id=scope and e.character_id=actor and e.counterpart=target
 and e.intensity>floor(extract(epoch from now()-e.updated_at)/3600)::integer*2
 order by e.intensity desc,e.emotion;
$$;
revoke all on function public.erika_read_thread_emotions(text,text,text) from public,anon,authenticated;
grant execute on function public.erika_read_thread_emotions(text,text,text) to service_role;
