-- Apply only after the Canadian staging erika-life worker has direct_queue support.
select cron.schedule('erika-staging-direct-replies','* * * * *',$job$
  select net.http_post(
    url:='https://mvkpgxqpcwsrdiqywohk.supabase.co/functions/v1/erika-life',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'x-erika-scheduler',(select decrypted_secret from vault.decrypted_secrets where name='erika_scheduler_proof' limit 1)
    ),
    body:='{"check":"direct_queue"}'::jsonb,
    timeout_milliseconds:=55000
  )
  where exists (
    select 1 from public.erika_direct_reply_queue
    where status='pending' and due_at<=now() and (lease_until is null or lease_until<=now())
  );
$job$);
