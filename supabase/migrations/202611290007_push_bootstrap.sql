create function public.erika_init_push_keys(public_key text, private_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public_key is null or private_key is null
    or public_key !~ '^[A-Za-z0-9_-]{87}$' or private_key !~ '^[A-Za-z0-9_-]{43}$'
  then return false; end if;
  perform pg_advisory_xact_lock(842103);
  if not exists (select 1 from vault.secrets where name in ('erika_push_public','erika_push_private')) then
    perform vault.create_secret(public_key,'erika_push_public');
    perform vault.create_secret(private_key,'erika_push_private');
  end if;
  return (select count(*)=2 from vault.secrets where name in ('erika_push_public','erika_push_private'));
end;
$$;
revoke all on function public.erika_init_push_keys(text,text) from public, anon, authenticated;
grant execute on function public.erika_init_push_keys(text,text) to service_role;
