create table public.erika_kindroid_source_records (
  fingerprint text primary key check (fingerprint ~ '^[a-f0-9]{64}$'),
  kind text not null check (kind in ('backstory','relationship','directive','journal','other')),
  body text not null check (char_length(body) between 1 and 16000),
  original_timestamp text,
  occurred_at timestamptz,
  imported_at timestamptz not null default now(),
  check ((original_timestamp is null) = (occurred_at is null))
);

alter table public.erika_kindroid_source_records enable row level security;
revoke all on public.erika_kindroid_source_records from public, anon, authenticated;
grant select, insert on public.erika_kindroid_source_records to service_role;
