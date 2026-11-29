create table public.erika_character_memories (
  character_id text not null check (character_id in ('erika','bella','mia')),
  source_type text not null check(source_type in ('direct','group','experience','social')),
  source_key text not null check(char_length(source_key) between 1 and 160),
  fingerprint text not null check(char_length(fingerprint) between 1 and 32),
  recollection text not null check(char_length(recollection) between 1 and 1200),
  created_at timestamptz not null default now(),
  primary key(character_id,source_type,source_key,fingerprint)
);
create index erika_character_memories_recent on public.erika_character_memories(character_id,created_at desc);
alter table public.erika_character_memories enable row level security;
revoke all on public.erika_character_memories from public, anon, authenticated;
grant select, insert on public.erika_character_memories to service_role;

create function public.erika_extract_main_memory() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.conversation_id='main' and new.type='text' and new.role='user' and
      new.text ~* '\m(remember|my favorite|i prefer|i always|i live|i work|my birthday)\M' then
    insert into public.erika_character_memories(character_id,source_type,source_key,fingerprint,recollection)
    values('erika','direct','main:'||new.id,'recollection','Alex said: '||left(new.text,1150))
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.erika_extract_main_memory() from public, anon, authenticated;
create trigger erika_extract_main_memory after insert on public.messages
for each row execute function public.erika_extract_main_memory();
