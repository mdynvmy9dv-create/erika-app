alter table public.erika_requested_photos add column capture_context jsonb, add column submitted_input jsonb;
create table public.erika_photo_style_state (
  id integer primary key check(id=1),
  active text not null check(active in ('everyday-v1','everyday-v2'))
);
create table public.erika_photo_style_history (
  id bigint generated always as identity primary key,
  style text not null,
  changed_at timestamptz not null default now()
);
alter table public.erika_photo_style_state enable row level security;
alter table public.erika_photo_style_history enable row level security;
revoke all on public.erika_photo_style_state, public.erika_photo_style_history from public,anon,authenticated;
grant select,update on public.erika_photo_style_state to service_role;
grant select,insert on public.erika_photo_style_history to service_role;
insert into public.erika_photo_style_state values(1,'everyday-v2');
insert into public.erika_photo_style_history(style) values('everyday-v2');
create function public.erika_approve_photo_style(preset text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.erika_photo_style_state set active=preset where id=1 and active<>preset;
  if not found then return false; end if;
  insert into public.erika_photo_style_history(style) values(preset);
  return true;
end;
$$;
revoke all on function public.erika_approve_photo_style(text) from public,anon,authenticated;
grant execute on function public.erika_approve_photo_style(text) to service_role;
