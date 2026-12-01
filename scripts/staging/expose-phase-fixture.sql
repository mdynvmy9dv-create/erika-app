-- Run only after the private fixture schema has passed the isolation readback.
begin;
do $guard$
begin
  if exists (select 1 from pg_roles, unnest(rolconfig) setting
    where rolname='authenticator' and setting like 'pgrst.db_schemas=%')
    or exists (select 1 from pg_db_role_setting s, unnest(s.setconfig) setting
      where setting like 'pgrst.db_schemas=%') then
    raise exception 'Explicit Data API schema settings require review';
  end if;
end
$guard$;
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, erika_phase_fixture';
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
