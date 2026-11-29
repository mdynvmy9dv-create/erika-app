create table public.erika_character_outreach (
  character_id text not null check(character_id in ('bella','mia')),
  day date not null,
  message text not null check(char_length(message) between 1 and 400),
  created_at timestamptz not null default now(),
  primary key(character_id,day)
);
alter table public.erika_character_outreach enable row level security;
revoke all on public.erika_character_outreach from public, anon, authenticated;
grant select, insert on public.erika_character_outreach to service_role;

alter table public.erika_character_memories drop constraint erika_character_memories_source_type_check;
alter table public.erika_character_memories add constraint erika_character_memories_source_type_check
check(source_type in ('direct','group','experience','social','voice'));

create or replace function public.erika_extract_main_memory() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.conversation_id='main' and new.type='text' and new.role='user' and
      new.text ~* '\m(remember|my favorite|i prefer|i always|i live|i work|my birthday|i love|my plan|i booked|i am planning)\M' then
    insert into public.erika_character_memories(character_id,source_type,source_key,fingerprint,recollection)
    values('erika',case when new.source='voice' then 'voice' else 'direct' end,
      case when new.source='voice' then 'voice:'||coalesce(left(nullif(new.metadata->>'realtime_item_id',''),150),new.id::text)
           else 'main:'||new.id end,'recollection','Alex said: '||left(new.text,1150))
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create table public.erika_photo_references (
  filename text primary key check(filename ~ '^studio-reference-[0-9a-f-]{36}\.(jpg|png|webp)$'),
  label text not null check(char_length(label) between 1 and 120),
  created_at timestamptz not null default now()
);
alter table public.erika_photo_references enable row level security;
revoke all on public.erika_photo_references from public,anon,authenticated;
grant select,insert on public.erika_photo_references to service_role;

grant insert on public.erika_visual_environments to service_role;
