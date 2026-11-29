create table public.erika_contact_photo_selection (
  character text primary key check (character = 'mia'),
  filename text not null references public.erika_photo_references(filename),
  selected_at timestamptz not null default now()
);
alter table public.erika_contact_photo_selection enable row level security;
revoke all on public.erika_contact_photo_selection from public, anon, authenticated;
grant select, insert, update on public.erika_contact_photo_selection to service_role;
