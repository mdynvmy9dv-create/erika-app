create table public.erika_visual_environments (
  id text primary key check (id ~ '^[a-z][a-z-]{1,32}$'),
  name text not null,
  description text not null check (char_length(description) between 1 and 1000),
  revision integer not null default 1 check (revision > 0)
);
create table public.erika_visual_environment_history (
  environment_id text not null references public.erika_visual_environments(id),
  revision integer not null,
  description text not null,
  recorded_at timestamptz not null default now(),
  primary key (environment_id, revision)
);
create table public.erika_character_visual_candidates (
  character_id text primary key check (character_id in ('bella','mia')),
  model text,
  version text check (version ~ '^[a-f0-9]{64}$'),
  trigger_word text,
  status text not null check (status in ('candidate','awaiting_model')),
  check ((status='awaiting_model' and model is null and version is null and trigger_word is null)
      or (status='candidate' and model is not null and version is not null and trigger_word is not null))
);
alter table public.erika_visual_environments enable row level security;
alter table public.erika_visual_environment_history enable row level security;
alter table public.erika_character_visual_candidates enable row level security;
revoke all on public.erika_visual_environments, public.erika_visual_environment_history, public.erika_character_visual_candidates from public, anon, authenticated;
grant select, update on public.erika_visual_environments to service_role;
grant select on public.erika_visual_environment_history, public.erika_character_visual_candidates to service_role;

create function public.erika_archive_visual_environment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.erika_visual_environment_history(environment_id,revision,description)
  values(new.id,new.revision,new.description);
  return new;
end;
$$;
revoke all on function public.erika_archive_visual_environment() from public, anon, authenticated;
create trigger erika_archive_visual_environment after insert or update on public.erika_visual_environments
for each row execute function public.erika_archive_visual_environment();

insert into public.erika_visual_environments(id,name,description) values
('apartment','Shared apartment','Modest Portland apartment with warm off-white walls, pale oak floors, black metal accents and a narrow entry with three hooks and a woven runner. The living room opens into the kitchen.'),
('bedroom','Bedroom','Beige walls, low wooden bed frame with white sheets, matching oak nightstands, a warm lamp on the right, and oatmeal curtains beside the bed.'),
('bathroom','Bathroom','Matte white subway tile, charcoal hexagonal floor tiles, single oak vanity with a round black-framed mirror, warm wall lights and sage towels.'),
('living-room','Living room','Oatmeal sofa against an off-white wall, walnut oval coffee table, olive throw, low oak media console and tall window beside a floor lamp.'),
('kitchen','Kitchen','Cream shaker cabinets with black pulls, pale oak open shelving, light stone countertop, white backsplash, and a narrow peninsula with two wooden stools.'),
('gym','Gym','Local training gym with dark rubber flooring, charcoal racks, one full-length mirror wall with an oak bench below it, and rectangular ceiling lights.'),
('workplace','Coffee shop','Portland neighborhood coffee shop with deep-green tile behind a stainless espresso station, pale wood counter, small chalkboard menu and front street-facing windows.'),
('car','Car','Charcoal cloth seats, black dashboard with matte silver trim, simple center console and a small canvas tote on the rear seat.'),
('neighborhood','Neighborhood','Portland neighborhood street with tree-lined sidewalks, low storefronts and a brick corner building.');

insert into public.erika_character_visual_candidates(character_id,model,version,trigger_word,status) values
('bella','mdynvmy9dv-create/erikafinal','61918d470edd391fed22c37a25de3698919239a9e9e13609549881ec932d4d00','ERIKAFINAL','candidate'),
('mia',null,null,null,'awaiting_model');
