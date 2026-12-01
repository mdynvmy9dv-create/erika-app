-- Run only on the existing Canadian staging project.
begin;
create schema erika_phase_fixture;
revoke all on schema erika_phase_fixture from public, anon, authenticated;
grant usage on schema erika_phase_fixture to service_role;

-- Replay the installed table shapes without copying owner rows or sequences.
do $fixture$
declare
  item record;
  ddl text;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and (table_name='messages' or table_name like 'erika\_%')
      and (column_default like '%nextval%' or column_default like '%public.%')
  ) then raise exception 'Unexpected shared sequence or default'; end if;

  for item in select tablename from pg_tables where schemaname='public'
    and (tablename='messages' or tablename like 'erika\_%')
  loop
    execute format('create table erika_phase_fixture.%1$I (like public.%1$I including all)',item.tablename);
    execute format('alter table erika_phase_fixture.%I enable row level security',item.tablename);
  end loop;

  -- Qualify public names in the catalog's FK, view and trigger definitions.
  perform set_config('search_path','pg_catalog',true);
  for item in select conrelid::regclass::text as relation, conname, pg_get_constraintdef(oid) as rule
    from pg_constraint where connamespace='public'::regnamespace and contype='f'
      and (select relnamespace from pg_class where oid=confrelid)='public'::regnamespace
      and exists(select 1 from pg_class c where c.oid=conrelid and
        (c.relname='messages' or c.relname like 'erika\_%'))
  loop
    execute format('alter table %s add constraint %I %s',replace(item.relation,'public.','erika_phase_fixture.'),
      item.conname,replace(item.rule,'public.','erika_phase_fixture.'));
  end loop;

  for item in select oid,proname from pg_proc where pronamespace='public'::regnamespace
    and proname in (
      'erika_append_message','erika_archive_model_route','erika_archive_visual_environment',
      'erika_bump_conversation_revision','erika_capture_inbox','erika_claim_direct',
      'erika_close_scheduled_activity','erika_correct_memory','erika_enqueue_direct',
      'erika_extract_main_memory','erika_finish_direct_revision','erika_finish_life_revision',
      'erika_finish_queued_direct','erika_finish_social_revision','erika_invalidate_world_replies',
      'erika_photo_inbox','erika_record_outfit','erika_release_direct','erika_stamp_social_delivery',
      'erika_start_direct_attempt','erika_update_inbox','erika_world_append','erika_write_reply_memories'
    )
  loop
    ddl:=replace(pg_get_functiondef(item.oid),'public.','erika_phase_fixture.');
    if ddl ~* '(vault|cron|storage|auth|net)\.' then
      raise exception 'Unexpected cross-schema reference in %',item.proname;
    end if;
    execute ddl;
  end loop;

  execute 'create view erika_phase_fixture.erika_world_current with (security_invoker=true) as ' ||
    replace(pg_get_viewdef('public.erika_world_current'::regclass),'public.','erika_phase_fixture.');
  for item in select pg_get_triggerdef(t.oid) as ddl
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_proc p on p.oid=t.tgfoid
    where c.relnamespace='public'::regnamespace and not t.tgisinternal
      and to_regprocedure('erika_phase_fixture.'||p.proname||'()') is not null
  loop
    execute replace(item.ddl,'public.','erika_phase_fixture.');
  end loop;
end
$fixture$;

-- Retain authoritative accounting, using a key that cannot collide with owner turns.
create function erika_phase_fixture.erika_reserve_text(event_id text, amount_ticks bigint)
returns boolean language sql security invoker set search_path='' as $$
  select public.erika_reserve_text('phase-fixture:'||event_id,amount_ticks) where event_id ~
    '^(grok-direct|social-thread):[a-f0-9-]{36}:[a-f0-9-]+$';
$$;
create function erika_phase_fixture.erika_settle_text(event_id text, actual_ticks bigint)
returns boolean language sql security invoker set search_path='' as $$
  select public.erika_settle_text('phase-fixture:'||event_id,actual_ticks) where event_id ~
    '^(grok-direct|social-thread):[a-f0-9-]{36}:[a-f0-9-]+$';
$$;

create table erika_phase_fixture.inference_claims (
  event_key text primary key
);
alter table erika_phase_fixture.inference_claims enable row level security;

create function erika_phase_fixture.erika_claim_fixture_inference(event_id text, requested_ticks bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  insert into erika_phase_fixture.inference_claims
  select event_key from public.erika_usage_reservations
  where event_key='phase-fixture:'||event_id and billed_ticks is null
    and month=date_trunc('month',now() at time zone 'America/Los_Angeles')::date
    and reserved_ticks>=requested_ticks and requested_ticks>0
  on conflict do nothing;
  return found;
end;
$$;

revoke all on all tables in schema erika_phase_fixture from public,anon,authenticated;
revoke all on all sequences in schema erika_phase_fixture from public,anon,authenticated;
revoke all on all functions in schema erika_phase_fixture from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema erika_phase_fixture to service_role;
grant usage on all sequences in schema erika_phase_fixture to service_role;
grant execute on all functions in schema erika_phase_fixture to service_role;

insert into erika_phase_fixture.erika_conversation_revisions(thread)
values ('erika'),('bella'),('mia'),('group'),('life');
insert into erika_phase_fixture.erika_state(id,location,pose,name_for_user)
values (1,'home','relaxed','Alex');

commit;
