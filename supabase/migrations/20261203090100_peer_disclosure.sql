alter table public.erika_social_turns add unique (thread, id);

create table public.erika_peer_memories (
  id uuid primary key default gen_random_uuid(),
  thread_id text not null,
  character_id text not null,
  turn_id uuid not null,
  foreign key (thread_id, turn_id) references public.erika_social_turns(thread, id),
  recollection text not null check (length(recollection) between 1 and 620),
  superseded_at timestamptz,
  confidential boolean not null default true,
  foreign key (thread_id, character_id)
    references public.erika_conversation_members(thread_id, participant)
);

create table public.erika_peer_disclosures (
  id uuid primary key default gen_random_uuid(),
  learned_from uuid not null references public.erika_peer_memories(id),
  source_character text not null,
  receiving_thread_id text not null,
  created_at timestamptz not null default now(),
  foreign key (receiving_thread_id, source_character)
    references public.erika_conversation_members(thread_id, participant),
  unique (learned_from, receiving_thread_id)
);

alter table public.erika_peer_memories enable row level security;
alter table public.erika_peer_disclosures enable row level security;
revoke all on public.erika_peer_memories, public.erika_peer_disclosures from public, anon, authenticated;
grant select, insert on public.erika_peer_memories to service_role;
grant select on public.erika_peer_disclosures to service_role;

create function public.erika_disclose_peer_memory(origin uuid, source_character text, destination text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  saved uuid;
begin
  insert into public.erika_peer_disclosures(learned_from, source_character, receiving_thread_id)
    select m.id, m.character_id, destination
    from public.erika_peer_memories m
    join public.erika_conversation_members receiver
      on receiver.thread_id = destination and receiver.participant = m.character_id
    where m.id = origin and m.character_id = erika_disclose_peer_memory.source_character
      and not m.confidential and m.superseded_at is null and m.thread_id <> destination
    on conflict do nothing returning id into saved;
  return saved;
end;
$$;
revoke all on function public.erika_disclose_peer_memory(uuid,text,text) from public, anon, authenticated;
grant execute on function public.erika_disclose_peer_memory(uuid,text,text) to service_role;

create function public.erika_read_peer_memory(requested_thread text, viewer text)
returns table (recollection text, learned_from uuid)
language sql stable security invoker set search_path = '' as $$
  select visible.recollection, visible.learned_from
  from public.erika_conversation_members member
  cross join lateral (
    select m.recollection, null::uuid as learned_from
    from public.erika_peer_memories m
    where m.thread_id = member.thread_id and m.character_id = member.participant and m.superseded_at is null
    union all
    select m.recollection, d.learned_from
    from public.erika_peer_disclosures d
    join public.erika_peer_memories m on m.id = d.learned_from
    where d.receiving_thread_id = member.thread_id and not m.confidential
  ) visible
  where member.thread_id = requested_thread and member.participant = viewer;
$$;
revoke all on function public.erika_read_peer_memory(text,text) from public, anon, authenticated;
grant execute on function public.erika_read_peer_memory(text,text) to service_role;

create function public.erika_supersede_peer_memory(origin uuid, owner_id text, scope_thread text, correction_turn uuid, corrected_text text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  prior public.erika_peer_memories%rowtype;
  replacement uuid;
begin
  update public.erika_peer_memories
  set superseded_at = clock_timestamp()
  where id = origin and character_id = owner_id and thread_id = scope_thread
    and superseded_at is null
  returning * into prior;
  if not found then return null; end if;
  insert into public.erika_peer_memories(thread_id, character_id, turn_id, recollection, confidential)
    values (prior.thread_id, prior.character_id, correction_turn, corrected_text, prior.confidential)
    returning id into replacement;
  return replacement;
end;
$$;
revoke all on function public.erika_supersede_peer_memory(uuid,text,text,uuid,text) from public, anon, authenticated;
grant execute on function public.erika_supersede_peer_memory(uuid,text,text,uuid,text) to service_role;
