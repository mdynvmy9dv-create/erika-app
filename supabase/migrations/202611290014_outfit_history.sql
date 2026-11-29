create table public.erika_outfit_history (
  revision integer primary key,
  changed_at timestamptz not null default now(),
  outfit jsonb not null
);
alter table public.erika_outfit_history enable row level security;
revoke all on public.erika_outfit_history from public, anon, authenticated;
grant select on public.erika_outfit_history to service_role;

create function public.erika_record_outfit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.current_outfit is not null and new.current_outfit is distinct from old.current_outfit then
    insert into public.erika_outfit_history (revision, outfit) values (new.revision, new.current_outfit);
  end if;
  return new;
end;
$$;
revoke all on function public.erika_record_outfit() from public, anon, authenticated;
create trigger erika_record_outfit after update on public.erika_closet
for each row execute function public.erika_record_outfit();
