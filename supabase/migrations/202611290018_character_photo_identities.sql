create table public.erika_approved_character_photo_identities (
  character_id text primary key references public.erika_character_visual_candidates(character_id),
  model text not null,
  version text not null check(version ~ '^[a-f0-9]{64}$'),
  trigger_word text not null,
  parameters jsonb not null default '{}'::jsonb check(jsonb_typeof(parameters)='object'),
  approved_at timestamptz not null default now()
);
alter table public.erika_approved_character_photo_identities enable row level security;
revoke all on public.erika_approved_character_photo_identities from public, anon, authenticated;
grant select on public.erika_approved_character_photo_identities to service_role;
