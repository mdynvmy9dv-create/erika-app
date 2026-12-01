alter table public.erika_social_turns add column reply_parent_id uuid;

create table public.erika_conversation_revisions (
  thread text primary key check (thread in ('erika','bella','mia','group','life')),
  version bigint not null default 0
);
insert into public.erika_conversation_revisions(thread)
values ('erika'),('bella'),('mia'),('group'),('life');
alter table public.erika_conversation_revisions enable row level security;
revoke all on public.erika_conversation_revisions from public, anon, authenticated;
grant select,update on public.erika_conversation_revisions to service_role;

create function public.erika_bump_conversation_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  target text;
begin
  if tg_table_name = 'messages' then
    if new.conversation_id <> 'main' or new.role <> 'user' or new.type <> 'text' then return new; end if;
    target := 'erika';
  else
    if coalesce(new.initiated_by_character,false) then return new; end if;
    target := new.thread;
  end if;
  update public.erika_conversation_revisions set version=version+1 where thread=target;
  update public.erika_conversation_revisions set version=version+1 where thread='life';
  return new;
end;
$$;
create trigger erika_main_reply_revision after insert on public.messages
for each row execute function public.erika_bump_conversation_revision();
create trigger erika_social_reply_revision after insert on public.erika_social_turns
for each row execute function public.erika_bump_conversation_revision();

create function public.erika_write_reply_memories(recollections jsonb)
returns void language sql security invoker set search_path = '' as $$
  insert into public.erika_character_memories(character_id,source_type,source_key,fingerprint,recollection)
    select character_id,source_type,source_key,fingerprint,recollection
    from jsonb_to_recordset(recollections) as item(character_id text,source_type text,source_key text,fingerprint text,recollection text)
    on conflict do nothing;
$$;

create function public.erika_finish_social_revision(turn_id uuid,owned_lease timestamptz,expected bigint,body text,recollections jsonb)
returns setof public.erika_social_turns language plpgsql security invoker set search_path = '' as $$
declare
  item public.erika_social_turns%rowtype;
  saved public.erika_social_turns%rowtype;
  current_version bigint;
begin
  select * into item from public.erika_social_turns where id=turn_id;
  if not found then return; end if;
  select version into current_version from public.erika_conversation_revisions where thread=item.thread for update;
  if current_version is distinct from expected then
    update public.erika_social_turns set reply_working_at=null
      where id=turn_id and status='pending' and reply_working_at=owned_lease;
    return;
  end if;
  update public.erika_social_turns set reply=body,status=case when body is null then 'silent' else 'done' end
    where id=turn_id and status='pending' and reply_working_at=owned_lease returning * into saved;
  if not found then return; end if;
  if not coalesce(saved.initiated_by_character,false) then
    update public.erika_social_turns set status='silent',reply_working_at=null
      where thread=saved.thread and status='pending' and reply_parent_id is distinct from saved.id
        and (created_at,id)<(saved.created_at,saved.id);
  end if;
  perform public.erika_write_reply_memories(recollections);
  return next saved;
end;
$$;

create function public.erika_finish_direct_revision(expected bigint,request_key text,body text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  current_version bigint;
  latest text;
begin
  select version into current_version from public.erika_conversation_revisions where thread='erika' for update;
  if current_version is distinct from expected then return false; end if;
  select metadata->>'erika_source_id' into latest from public.messages
    where conversation_id='main' and role='user' and type='text' order by created_at desc,id desc limit 1;
  if latest is distinct from 'direct-user:'||request_key then return false; end if;
  if body is null then return true; end if;
  return public.erika_append_message(body,null,clock_timestamp(),'direct-assistant:'||request_key,'assistant','text');
end;
$$;

create function public.erika_finish_life_revision(expected bigint,event_day date,event_task text,owned_at timestamptz,body jsonb,plans jsonb,recollections jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  current_version bigint;
  activity jsonb;
begin
  select version into current_version from public.erika_conversation_revisions where thread='life' for update;
  update public.erika_life_events
    set status=case when current_version=expected then 'done' else 'failed' end,
        content=case when current_version=expected then body else content end
    where day=event_day and task=event_task and created_at=owned_at and status='running';
  if not found or current_version is distinct from expected then return false; end if;
  if event_task='background' then
    for activity in select * from jsonb_array_elements(plans) loop
      if activity->>'state' is distinct from 'proposed' or activity->>'kind' is distinct from 'activity'
        or (activity->'participants') ? 'alex' or (activity->'audience') ? 'alex' then
        raise exception 'Invalid planned activity';
      end if;
      perform public.erika_world_append(activity,0);
    end loop;
  end if;
  perform public.erika_write_reply_memories(recollections);
  return true;
end;
$$;
revoke all on function public.erika_bump_conversation_revision(),public.erika_write_reply_memories(jsonb),public.erika_finish_social_revision(uuid,timestamptz,bigint,text,jsonb),
  public.erika_finish_direct_revision(bigint,text,text),public.erika_finish_life_revision(bigint,date,text,timestamptz,jsonb,jsonb,jsonb)
from public, anon, authenticated;
grant execute on function public.erika_bump_conversation_revision(),public.erika_write_reply_memories(jsonb),public.erika_finish_social_revision(uuid,timestamptz,bigint,text,jsonb),
  public.erika_finish_direct_revision(bigint,text,text),public.erika_finish_life_revision(bigint,date,text,timestamptz,jsonb,jsonb,jsonb)
to service_role;
