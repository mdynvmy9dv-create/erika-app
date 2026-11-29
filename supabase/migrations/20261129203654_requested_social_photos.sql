create table public.erika_requested_photos (
  id uuid primary key,
  thread text not null check (thread in ('bella','mia')),
  request_text text not null check (char_length(request_text) between 1 and 1200),
  prompt text not null check (char_length(prompt) between 1 and 2400),
  status text not null default 'queued' check (status in ('queued','starting','pending','done','failed')),
  created_at timestamptz not null default now(),
  lease_at timestamptz,
  prediction_id text,
  image_path text,
  delivered_at timestamptz,
  check ((status='done')=(image_path is not null and delivered_at is not null))
);
create index erika_requested_photos_thread on public.erika_requested_photos(thread,created_at desc);
create index erika_requested_photos_active on public.erika_requested_photos(created_at) where status in ('queued','starting','pending');
alter table public.erika_requested_photos enable row level security;
revoke all on public.erika_requested_photos from public, anon, authenticated;
grant select, insert, update on public.erika_requested_photos to service_role;

create function public.erika_photo_inbox() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    update public.erika_inbox set preview='Photo requested',preview_at=clock_timestamp() where thread=new.thread;
  elsif new.status='done' and old.status<>'done' then
    update public.erika_inbox set received=received+1,preview='Photo',preview_at=clock_timestamp() where thread=new.thread;
  end if;
  return new;
end;
$$;
revoke all on function public.erika_photo_inbox() from public, anon, authenticated;
grant execute on function public.erika_photo_inbox() to service_role;
create trigger erika_requested_photo_inbox after insert or update of status on public.erika_requested_photos
for each row execute function public.erika_photo_inbox();

do $$
declare
  existing record;
begin
  select jobid,command into existing from cron.job where jobname='erika-staging-inbox';
  if found then
    perform cron.alter_job(existing.jobid,command:=replace(existing.command,'where exists (',
      $condition$where exists (
        select 1 from public.erika_requested_photos
        where status in ('queued','starting','pending')
          and (lease_at is null or lease_at<now()-interval '4 minutes')
      ) or exists ($condition$));
  end if;
end;
$$;
