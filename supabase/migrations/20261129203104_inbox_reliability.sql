create table public.erika_inbox (
  thread text primary key check (thread in ('erika','bella','mia','group')),
  received integer not null default 0,
  read_through integer not null default 0,
  notified_through integer not null default 0,
  forced_unread boolean not null default false,
  pinned boolean not null default false,
  muted boolean not null default false,
  preview text,
  preview_at timestamptz,
  push_lease timestamptz
);
alter table public.erika_inbox enable row level security;
revoke all on public.erika_inbox from public, anon, authenticated;
grant select, update on public.erika_inbox to service_role;
insert into public.erika_inbox(thread) values ('erika'),('bella'),('mia'),('group');

-- Preserve the prior conversation previews without treating imported history as new delivery.
with previews as (
  select 'erika' as thread, case when type='image' then 'Photo' else text end as body, created_at
    from public.messages where conversation_id='main'
  union all
  select thread, coalesce(reply,message), created_at from public.erika_social_turns
  union all
  select character_id, message, created_at from public.erika_character_outreach
), latest as (
  select distinct on (thread) thread, body, created_at from previews order by thread, created_at desc nulls last
)
update public.erika_inbox i set preview=left(latest.body,260), preview_at=latest.created_at
from latest where latest.thread=i.thread;

create function public.erika_capture_inbox() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  conversation text;
  body text;
  incoming boolean;
begin
  if tg_table_name='messages' then
    if new.conversation_id <> 'main' or coalesce(new.source,'')='kindroid' then return new; end if;
    conversation := 'erika';
    body := case when new.type='image' then 'Photo' else new.text end;
    incoming := new.role='assistant';
  elsif tg_table_name='erika_social_turns' then
    if tg_op='UPDATE' then
      if new.status <> 'done' or old.status='done' then return new; end if;
    end if;
    conversation := new.thread;
    body := coalesce(new.reply,new.message);
    incoming := new.status='done';
  else
    conversation := new.character_id;
    body := new.message;
    incoming := true;
  end if;
  update public.erika_inbox
  set received=received+case when incoming then 1 else 0 end,
      preview=left(body,260), preview_at=clock_timestamp()
  where thread=conversation;
  return new;
end;
$$;
revoke all on function public.erika_capture_inbox() from public, anon, authenticated;
grant execute on function public.erika_capture_inbox() to service_role;
create trigger erika_messages_inbox after insert on public.messages
for each row execute function public.erika_capture_inbox();
create trigger erika_turns_inbox after insert or update of status on public.erika_social_turns
for each row execute function public.erika_capture_inbox();
create trigger erika_outreach_inbox after insert on public.erika_character_outreach
for each row execute function public.erika_capture_inbox();

create function public.erika_update_inbox(
  conversation text, seen integer default null, manual_unread boolean default null,
  pin boolean default null, mute boolean default null
) returns setof public.erika_inbox language sql security invoker set search_path='' as $$
  update public.erika_inbox i
  set read_through=case when seen is null then i.read_through
      else greatest(i.read_through,least(i.received,seen)) end,
      forced_unread=coalesce(manual_unread,i.forced_unread),
      pinned=coalesce(pin,i.pinned), muted=coalesce(mute,i.muted),
      notified_through=case when mute is true then i.received else i.notified_through end
  where i.thread=conversation
  returning i.*;
$$;
revoke all on function public.erika_update_inbox(text,integer,boolean,boolean,boolean) from public, anon, authenticated;
grant execute on function public.erika_update_inbox(text,integer,boolean,boolean,boolean) to service_role;

alter table public.erika_social_turns add column reply_due_at timestamptz;
alter table public.erika_social_turns add column reply_working_at timestamptz;
