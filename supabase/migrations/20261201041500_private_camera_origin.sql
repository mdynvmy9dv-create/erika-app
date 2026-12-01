alter table public.erika_requested_photos
  drop constraint erika_requested_photos_origin_check,
  add constraint erika_requested_photos_origin_check check (origin in ('requested','spontaneous','camera')),
  drop constraint erika_requested_photos_request_text_check,
  add constraint erika_requested_photos_request_text_check check (
    (origin in ('requested','camera') and char_length(request_text) between 1 and 1200)
    or (origin='spontaneous' and request_text='')
  );

create or replace function public.erika_photo_inbox() returns trigger
language plpgsql set search_path to '' as $$
begin
  if new.origin='camera' or left(coalesce(new.comparison_label,''),11)='assessment-' then
    return new;
  end if;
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
