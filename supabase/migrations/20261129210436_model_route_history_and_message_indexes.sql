create table public.erika_model_route_history (
  id bigint generated always as identity primary key,
  task text not null,
  provider text not null,
  model text not null,
  replaced_at timestamptz not null default now()
);
alter table public.erika_model_route_history enable row level security;
revoke all on public.erika_model_route_history from public,anon,authenticated;
grant select,insert on public.erika_model_route_history to service_role;
grant usage on sequence public.erika_model_route_history_id_seq to service_role;
create index erika_model_route_history_task on public.erika_model_route_history(task,id desc);

create function public.erika_archive_model_route() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if (old.provider,old.model) is distinct from (new.provider,new.model) then
    insert into public.erika_model_route_history(task,provider,model) values(old.task,old.provider,old.model);
  end if;
  return new;
end;
$$;
revoke all on function public.erika_archive_model_route() from public,anon,authenticated;
grant execute on function public.erika_archive_model_route() to service_role;
create trigger erika_model_route_history_on_update after update on public.erika_model_routes
for each row execute function public.erika_archive_model_route();

create index if not exists erika_messages_conversation_recent on public.messages(conversation_id,created_at desc,id desc);
create index if not exists erika_messages_photo_recent on public.messages(conversation_id,created_at desc,id desc) where type='image';

alter table public.erika_social_turns drop constraint erika_social_turns_status_check;
alter table public.erika_social_turns add constraint erika_social_turns_status_check check(status in ('pending','done','failed','silent'));
