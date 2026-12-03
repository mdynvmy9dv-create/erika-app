alter table public.erika_conversation_revisions drop constraint erika_conversation_revisions_thread_check;
alter table public.erika_conversation_revisions add constraint erika_conversation_revisions_thread_check
 check (thread in ('erika','bella','mia','group','life','peer','erika-mia','bella-mia','erika-bella'));
insert into public.erika_conversation_revisions(thread) values ('peer'),('erika-mia'),('bella-mia'),('erika-bella');

alter table public.erika_social_turns drop constraint erika_social_turns_thread_check;
alter table public.erika_social_turns drop constraint erika_social_turns_check1;
alter table public.erika_social_turns add column author text;
alter table public.erika_social_turns add constraint erika_social_thread_fk foreign key (thread)
 references public.erika_conversation_threads(id);
alter table public.erika_social_turns add constraint erika_social_author_fk foreign key (thread,author)
 references public.erika_conversation_members(thread_id,participant);
alter table public.erika_social_turns add constraint erika_social_recipient_fk
 check ((thread='bella' and speaker='Bella') or (thread='mia' and speaker='Mia') or thread='group'
   or (author is not null and author<>lower(speaker) and author<>'alex' and
     (thread='peer' or (thread='erika-mia' and speaker in ('Erika','Mia'))
       or (thread='bella-mia' and speaker in ('Bella','Mia'))
       or (thread='erika-bella' and speaker in ('Erika','Bella')))));
create unique index erika_peer_one_reply_parent on public.erika_social_turns(thread,reply_parent_id)
 where author is not null and thread in ('peer','erika-mia','bella-mia','erika-bella');
alter table public.erika_social_turns add constraint erika_peer_parent_thread_fk
 foreign key (thread,reply_parent_id) references public.erika_social_turns(thread,id) not valid;

create function public.erika_admit_peer_turn() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.thread not in ('peer','erika-mia','bella-mia','erika-bella') then return new; end if;
  -- Lock the same revision row used by the reply commit so admissions serialize.
  update public.erika_conversation_revisions set version=version+1 where thread=new.thread;
  if exists (select 1 from public.erika_social_turns where thread=new.thread and status='pending')
     or (select count(*) from public.erika_social_turns where thread=new.thread
         and created_at > clock_timestamp()-interval '1 day') >= 20
  then raise exception 'Peer turn limit reached'; end if;
  new.initiated_by_character := true;
  new.created_at := clock_timestamp();
  return new;
end;
$$;
create trigger erika_peer_turn_admission before insert on public.erika_social_turns
for each row execute function public.erika_admit_peer_turn();

create function public.erika_capture_peer_memory() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.thread in ('peer','erika-mia','bella-mia','erika-bella')
    and old.status='pending' and new.status='done' then
    insert into public.erika_peer_memories(thread_id,character_id,turn_id,recollection)
    values (new.thread,lower(new.speaker),new.id,left(new.message,620));
  end if;
  return new;
end;
$$;
create trigger erika_peer_memory_on_reply after update of status on public.erika_social_turns
for each row execute function public.erika_capture_peer_memory();
