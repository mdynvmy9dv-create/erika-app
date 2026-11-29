create function public.erika_save_photo_config(config jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare saved_id bigint;
begin
  insert into public.erika_photo_model_configs(model,version,trigger,parameters,label)
  values(config->>'model',config->>'version',config->>'trigger',config->'parameters',config->>'label')
  returning id into saved_id;
  update public.erika_photo_model_active set config_id=saved_id where id=1;
  if not found then raise exception 'Missing photo configuration pointer'; end if;
  return saved_id;
end;
$$;
revoke all on function public.erika_save_photo_config(jsonb) from public, anon, authenticated;
grant execute on function public.erika_save_photo_config(jsonb) to service_role;
