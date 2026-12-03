create or replace function public.erika_capture_inbox() returns trigger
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
  if not exists (
    select 1 from public.erika_conversation_members member
    where member.thread_id=case when conversation='erika' then 'main' else conversation end
      and member.participant='alex'
  ) then return new; end if;
  update public.erika_inbox
  set received=received+case when incoming then 1 else 0 end,
      preview=left(body,260), preview_at=clock_timestamp()
  where thread=conversation;
  return new;
end;
$$;
