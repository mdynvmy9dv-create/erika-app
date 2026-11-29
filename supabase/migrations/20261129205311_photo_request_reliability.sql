alter table public.erika_requested_photos
  drop constraint erika_requested_photos_thread_check,
  add constraint erika_requested_photos_thread_check check (thread in ('erika','bella','mia')),
  add column resumed_at timestamptz,
  add column failure_code text check (failure_code in (
    'budget','unavailable','submission_uncertain','provider_rejected','provider_failed','storage','expired'
  ));

-- Preserve old rows without inferring a cause the previous worker did not record.
update public.erika_requested_photos set failure_code='unavailable'
where status='failed' and failure_code is null;

-- A retry reuses the existing request. Only requeue a pre-submission failure
-- or resume retrieval from an existing provider prediction.
create function public.erika_retry_requested_photo(request_id uuid, conversation text)
returns setof public.erika_requested_photos language sql security invoker set search_path='' as $$
  update public.erika_requested_photos job
  set status=case when job.prediction_id is null then 'queued' else 'pending' end,
      failure_code=null, lease_at=null, resumed_at=now()
  where id=request_id and thread=conversation and status='failed'
    and (
      (prediction_id is not null and failure_code='storage') or
      (prediction_id is null and failure_code in ('budget','unavailable')
        and not exists (select 1 from public.erika_usage_reservations where event_key='requested-photo:'||job.id))
    )
  returning job.*;
$$;
revoke all on function public.erika_retry_requested_photo(uuid,text) from public, anon, authenticated;
grant execute on function public.erika_retry_requested_photo(uuid,text) to service_role;
