create table public.erika_direct_reply_queue (
  slot boolean primary key default true check(slot),
  target_revision bigint not null,
  request_id uuid not null,
  first_message_id bigint not null,
  due_at timestamptz not null default clock_timestamp(),
  queued_at timestamptz not null default clock_timestamp(),
  lease uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  status text not null default 'pending' check(status in ('pending','done','failed'))
);
alter table public.erika_direct_reply_queue enable row level security;
revoke all on public.erika_direct_reply_queue from public,anon,authenticated;
grant select,insert,update on public.erika_direct_reply_queue to service_role;

create function public.erika_enqueue_direct(body text,request_key uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  first_id bigint;
  current_version bigint;
begin
  if body is null or char_length(trim(body)) not between 1 and 1600 then raise exception 'Invalid message'; end if;
  -- Same order as the revision trigger and guarded commit.
  perform 1 from public.erika_conversation_revisions where thread='erika' for update;
  if not public.erika_append_message(body,null,clock_timestamp(),'direct-user:'||request_key,'user','text') then
    return false;
  end if;
  select id into strict first_id from public.messages where metadata->>'erika_source_id'='direct-user:'||request_key;
  select version into strict current_version from public.erika_conversation_revisions where thread='erika';
  insert into public.erika_direct_reply_queue as q(target_revision,request_id,first_message_id)
  values(current_version,request_key,first_id)
  on conflict(slot) do update set target_revision=excluded.target_revision,request_id=excluded.request_id,
    first_message_id=case when q.status in ('pending','failed') then q.first_message_id else excluded.first_message_id end,
    due_at=clock_timestamp(),queued_at=clock_timestamp(),lease=null,lease_until=null,attempts=0,status='pending';
  return true;
end;
$$;

create function public.erika_claim_direct(request_key uuid,lease_key uuid)
returns setof public.erika_direct_reply_queue language plpgsql security invoker set search_path='' as $$
declare current_version bigint;
begin
  select version into strict current_version from public.erika_conversation_revisions where thread='erika' for update;
  update public.erika_direct_reply_queue set status='failed',lease=null,lease_until=null
    where status='pending' and attempts>=3 and lease_until<=clock_timestamp();
  return query update public.erika_direct_reply_queue q
    set lease=lease_key,lease_until=clock_timestamp()+interval '90 seconds',target_revision=current_version
    where q.status='pending' and q.due_at<=clock_timestamp() and q.attempts<3
      and (request_key is null or q.request_id=request_key)
      and (q.lease_until is null or q.lease_until<=clock_timestamp())
    returning q.*;
end;
$$;

create function public.erika_start_direct_attempt(lease_key uuid,expected bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
declare current_version bigint;
begin
  select version into strict current_version from public.erika_conversation_revisions where thread='erika' for update;
  if current_version<>expected then return false; end if;
  update public.erika_direct_reply_queue set attempts=attempts+1
    where lease=lease_key and target_revision=expected and status='pending' and lease_until>clock_timestamp() and attempts<3;
  return found;
end;
$$;

create function public.erika_finish_queued_direct(lease_key uuid,expected bigint,body text,outfit_text text default null)
returns boolean language plpgsql security invoker set search_path='' as $$
declare current_version bigint; item public.erika_direct_reply_queue%rowtype;
begin
  select version into strict current_version from public.erika_conversation_revisions where thread='erika' for update;
  select * into item from public.erika_direct_reply_queue where lease=lease_key and target_revision=expected
    and status='pending' and lease_until>clock_timestamp() for update;
  if not found or current_version<>expected then return false; end if;
  if not public.erika_finish_direct_revision(expected,item.request_id::text,body) then return false; end if;
  if outfit_text is not null then
    insert into public.erika_diary(summary,outfit)
      select 'He said: "'||text||'"',outfit_text from public.messages
        where conversation_id='main' and role='user' and type='text' and id>=item.first_message_id
        order by id;
    if body is not null then
      insert into public.erika_diary(summary,outfit) values('She said: "'||body||'"',outfit_text);
    end if;
  end if;
  update public.erika_direct_reply_queue set status='done',lease=null,lease_until=null where lease=lease_key;
  return true;
end;
$$;

create function public.erika_release_direct(lease_key uuid,resume_at timestamptz,terminal boolean,failed_attempt boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.erika_direct_reply_queue set lease=null,lease_until=null,due_at=resume_at,
    attempts=case when failed_attempt then least(3,attempts+1) else attempts end,
    status=case when terminal or attempts + case when failed_attempt then 1 else 0 end >=3 then 'failed' else 'pending' end
    where lease=lease_key and status='pending';
end;
$$;

revoke all on function public.erika_enqueue_direct(text,uuid),public.erika_claim_direct(uuid,uuid),
  public.erika_start_direct_attempt(uuid,bigint),public.erika_finish_queued_direct(uuid,bigint,text,text),
  public.erika_release_direct(uuid,timestamptz,boolean,boolean) from public,anon,authenticated;
grant execute on function public.erika_enqueue_direct(text,uuid),public.erika_claim_direct(uuid,uuid),
  public.erika_start_direct_attempt(uuid,bigint),public.erika_finish_queued_direct(uuid,bigint,text,text),
  public.erika_release_direct(uuid,timestamptz,boolean,boolean) to service_role;

create function public.erika_invalidate_world_replies() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.kind not in ('location','activity','event','commitment') then return new; end if;
  -- Life finalization owns the life revision while recording its routine plans.
  if new.revision=1 and new.kind='activity' and new.state='proposed'
    and new.source like 'Fictional routine for %' then return new; end if;
  perform 1 from public.erika_conversation_revisions order by (thread='life'),thread for update;
  update public.erika_conversation_revisions set version=version+1;
  update public.erika_direct_reply_queue set due_at=clock_timestamp()
    where status='pending' and lease is null;
  return new;
end;
$$;
revoke all on function public.erika_invalidate_world_replies() from public,anon,authenticated;
grant execute on function public.erika_invalidate_world_replies() to service_role;
create trigger erika_world_reply_revision after insert on public.erika_world_revisions
for each row execute function public.erika_invalidate_world_replies();

alter table public.erika_social_turns add column reply_committed_at timestamptz;
create function public.erika_stamp_social_delivery() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status='done' and old.status is distinct from new.status then
    new.reply_committed_at=clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function public.erika_stamp_social_delivery() from public,anon,authenticated;
grant execute on function public.erika_stamp_social_delivery() to service_role;
create trigger erika_social_delivery_stamp before update on public.erika_social_turns
for each row execute function public.erika_stamp_social_delivery();
