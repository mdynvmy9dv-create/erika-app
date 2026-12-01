-- Only run after fixture browser requests and manual drains have stopped.
-- Installation requires no preexisting authenticator override.
begin;
alter role authenticator reset pgrst.db_schemas;
drop schema if exists erika_phase_fixture cascade;
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
commit;

select count(*) as fixture_schemas from pg_namespace where nspname='erika_phase_fixture';
