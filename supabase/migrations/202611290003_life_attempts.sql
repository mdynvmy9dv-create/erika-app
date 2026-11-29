alter table public.erika_life_events
  add column attempts integer not null default 1 check (attempts between 1 and 2);
