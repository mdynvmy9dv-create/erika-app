create extension if not exists pg_cron;
create extension if not exists pg_net;

create function public.erika_validate_scheduler(proof text)
returns boolean language sql security definer set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'erika_scheduler_proof'
      and decrypted_secret = proof
      and length(proof) = 64
  );
$$;
revoke all on function public.erika_validate_scheduler(text) from public, anon, authenticated;
grant execute on function public.erika_validate_scheduler(text) to service_role;
