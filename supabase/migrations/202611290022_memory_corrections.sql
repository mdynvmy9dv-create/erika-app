alter table public.erika_character_memories add column superseded_at timestamptz;
alter table public.erika_character_memories add column corrects jsonb;

create function public.erika_correct_memory(person text,source_kind text,source_id text,source_fingerprint text,replacement text,correction_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if char_length(trim(replacement)) not between 1 and 700 then return false; end if;
  update public.erika_character_memories set superseded_at=now()
    where character_id=person and source_type=source_kind and source_key=source_id and fingerprint=source_fingerprint and superseded_at is null;
  if not found then return false; end if;
  insert into public.erika_character_memories(character_id,source_type,source_key,fingerprint,recollection,corrects)
  values(person,'direct','owner-correction:'||correction_id,'recollection',trim(replacement),
    jsonb_build_object('source_type',source_kind,'source_key',source_id,'fingerprint',source_fingerprint));
  return true;
end;
$$;
revoke all on function public.erika_correct_memory(text,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.erika_correct_memory(text,text,text,text,text,uuid) to service_role;
grant update(superseded_at) on public.erika_character_memories to service_role;
