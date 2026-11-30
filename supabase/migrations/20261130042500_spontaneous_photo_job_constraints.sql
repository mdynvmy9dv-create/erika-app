alter table public.erika_requested_photos
  drop constraint erika_requested_photos_request_text_check,
  add constraint erika_requested_photos_request_text_check check (
    (origin='requested' and char_length(request_text) between 1 and 1200)
    or (origin='spontaneous' and request_text='')
  ),
  drop constraint erika_requested_photos_failure_code_check,
  add constraint erika_requested_photos_failure_code_check check (
    failure_code in ('budget','unavailable','submission_uncertain','provider_rejected','provider_failed','storage','expired','authorization')
  );
