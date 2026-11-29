-- Update only the existing Canadian job, preserving its enabled state.
select cron.alter_job(job_id := jobid, command := $job$
  with clock as (select now() at time zone 'America/Los_Angeles' as local_time)
  select net.http_post(
    url := 'https://mvkpgxqpcwsrdiqywohk.supabase.co/functions/v1/erika-life',
    headers := jsonb_build_object('x-erika-scheduler', proof.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 140000
  )
  from clock
  join vault.decrypted_secrets proof on proof.name = 'erika_scheduler_proof'
  where extract(hour from clock.local_time) >= 9
    and extract(hour from clock.local_time) < 20
    and (
      exists (select 1 from public.erika_deferred_replies where due_at<=now() and attempts<2 and
        (status='pending' or (status='running' and lease<now()-interval '5 minutes')))
      or (not exists (
        select 1 from public.erika_life_events
        where day = clock.local_time::date and status <> 'done' and attempts >= 2
          and (status = 'failed' or created_at < now() - interval '5 minutes')
      ) and (
      (select count(*) from public.erika_life_events where day=clock.local_time::date and status='done') < 3
      or exists (select 1 from public.erika_daily_delivery where day=clock.local_time::date and not settled)
      or (
        exists (select 1 from public.erika_life_events where day=clock.local_time::date and task='background'
          and status='done' and (content ? 'outreach' or content ? 'photoMoment'))
        and not exists (select 1 from public.erika_daily_delivery where day=clock.local_time::date)
      )
    )));
$job$)
from cron.job where jobname='erika-staging-life';
