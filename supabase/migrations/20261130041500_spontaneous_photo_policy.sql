alter table public.erika_delivery_settings add column spontaneous_photo_policy jsonb;
alter table public.erika_requested_photos add column origin text not null default 'requested'
  check (origin in ('requested','spontaneous'));

create or replace function public.erika_photo_inbox() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op='INSERT' then
    if new.origin='requested' then
      update public.erika_inbox set preview='Photo requested',preview_at=clock_timestamp() where thread=new.thread;
    end if;
  elsif new.status='done' and old.status<>'done' then
    update public.erika_inbox set received=received+1,preview='Photo',preview_at=clock_timestamp() where thread=new.thread;
  end if;
  return new;
end;
$$;
