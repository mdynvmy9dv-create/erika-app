-- The staging inbox checks once per minute without running the broader life tasks.
-- Installing this migration on an environment without the staging scheduler is a no-op.
do $$
begin
  if exists (select 1 from cron.job where jobname='erika-staging-life' and active) then
    perform cron.schedule('erika-staging-inbox','* * * * *',$job$
      select net.http_post(
        url:='https://mvkpgxqpcwsrdiqywohk.supabase.co/functions/v1/erika-life',
        headers:=jsonb_build_object(
          'Content-Type','application/json',
          'x-erika-scheduler',(select decrypted_secret from vault.decrypted_secrets where name='erika_scheduler_proof' limit 1)
        ),
        body:='{"check":"queue"}'::jsonb,
        timeout_milliseconds:=55000
      )
      where exists (
        select 1 from public.erika_social_turns
        where status='pending' and reply_due_at<=now()
          and (reply_working_at is null or reply_working_at<now()-interval '2 minutes')
      ) or (
        extract(hour from now() at time zone 'America/Los_Angeles') between 9 and 19
        and exists (select 1 from public.erika_push_devices)
        and exists (
          select 1 from public.erika_inbox
          where not muted and received>greatest(read_through,notified_through)
            and preview_at>now()-interval '1 day'
            and (push_lease is null or push_lease<now()-interval '90 seconds')
        )
      );
    $job$);
  end if;
end;
$$;
