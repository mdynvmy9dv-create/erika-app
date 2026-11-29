-- Apply only to Canadian staging. The job stays inactive until Edge credentials are checked.
select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'erika_scheduler_proof'
)
where not exists (select 1 from vault.secrets where name = 'erika_scheduler_proof');

select cron.alter_job(
  job_id := cron.schedule('erika-staging-life', '*/20 * * * *', $job$
    with clock as (select now() at time zone 'America/Los_Angeles' as local_time)
    select net.http_post(
      url := 'https://mvkpgxqpcwsrdiqywohk.supabase.co/functions/v1/erika-life',
      headers := jsonb_build_object('x-erika-scheduler', proof.decrypted_secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 130000
    )
    from clock
    join vault.decrypted_secrets proof on proof.name = 'erika_scheduler_proof'
    where extract(hour from clock.local_time) >= 9
      and extract(hour from clock.local_time) < 20
      and not exists (
        select 1 from public.erika_life_events
        where day = clock.local_time::date and status <> 'done' and attempts >= 2
          and (status = 'failed' or created_at < now() - interval '5 minutes')
      )
      and (select count(*) from public.erika_life_events
           where day = clock.local_time::date and status = 'done') < 3;
  $job$),
  active := false
);
