-- Run inside ONE transaction on staging. All objects and sequences are session-local.
-- Bind persona JSON from authenticated six_month_persona as the one SQL literal below.
do $isolated$
declare report jsonb;
begin
 begin
set local search_path=pg_catalog;
create temporary table sim_clock(t timestamptz not null);
insert into pg_temp.sim_clock values('2026-12-07 08:00 America/Los_Angeles');
create function pg_temp.sim_now() returns timestamptz language sql stable as
'select t from pg_temp.sim_clock';
create temporary table sim_days as select * from jsonb_to_recordset(__PERSONA__::jsonb)
 as d(day int,message text,reply text,emotion text,photo boolean);
create temporary table sim_report(day int, result jsonb);
create temporary table messages(id bigint generated always as identity primary key,role text,type text,text text,image text,
 created_at timestamptz,source text,conversation_id text,metadata jsonb);
create unique index sim_message on pg_temp.messages((metadata->>'erika_source_id')) where metadata->>'erika_source_id' is not null;
create temporary table erika_state(id int,location text);
insert into pg_temp.erika_state values(1,'Shared apartment');
do $setup$
declare rel text; f record; body text;
begin
 foreach rel in array array['erika_direct_reply_queue','erika_conversation_revisions','erika_character_memories','erika_character_beliefs',
 'erika_character_affect','erika_fictional_transactions','erika_fictional_accounts','erika_pay_profiles','erika_work_shifts','erika_career_events'] loop
   execute format('create temporary table %I (like public.%I including defaults including indexes including constraints)',rel,rel);
 end loop;
 -- Read-only dependencies of Today; no household data is copied.
 foreach rel in array array['erika_room_sessions','erika_visual_environments','erika_world_current','erika_diary'] loop
   execute format('create temporary table %I as select * from public.%I with no data',rel,rel);
 end loop;
 for f in select c.relname,a.attname from pg_attribute a join pg_class c on c.oid=a.attrelid
 where c.relnamespace=pg_my_temp_schema() and a.atthasdef and a.atttypid='timestamptz'::regtype loop
   execute format('alter table pg_temp.%I alter column %I set default pg_temp.sim_now()',f.relname,f.attname);
 end loop;
 for f in select p.oid from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=any(array[
 'erika_append_message','erika_extract_main_memory','erika_bump_conversation_revision','erika_enqueue_direct','erika_claim_direct',
 'erika_start_direct_attempt','erika_finish_direct_revision','erika_finish_queued_direct','erika_finish_direct_continuity','erika_finish_direct_milestone',
 'erika_record_reported_preference','erika_read_continuity','erika_shift_earnings','erika_schedule_work_shift','erika_record_shift_outcome',
 'erika_settle_weekly_pay','erika_record_career_event','erika_recent_career_milestone','erika_today_summary']) loop
   body:=replace(replace(pg_get_functiondef(f.oid),'public.','pg_temp.'),'SECURITY DEFINER','SECURITY INVOKER');
   execute regexp_replace(body,'\m(now|clock_timestamp)\(\)','pg_temp.sim_now()','g');
 end loop;
end $setup$;
create trigger sim_memory after insert on pg_temp.messages for each row execute function pg_temp.erika_extract_main_memory();
create trigger sim_revision after insert on pg_temp.messages for each row execute function pg_temp.erika_bump_conversation_revision();
insert into pg_temp.erika_conversation_revisions(thread) values('erika'),('life');
insert into pg_temp.erika_fictional_accounts values('erika',35000,20000);
insert into pg_temp.erika_pay_profiles values('erika','Barista','Coffee shop',1850,1000,5);
do $run$
declare d record; localday date; shift uuid; req uuid; lease uuid; rev bigint; outcome text; event jsonb; card jsonb;
 recent_hit boolean; recall text; reply text; turns int:=0; photos int:=0; cards int:=0; replay int; result boolean;
begin
 if (select count(distinct day) from pg_temp.sim_days)<>180 then raise exception 'Incomplete persona'; end if;
 for d in select * from pg_temp.sim_days order by day loop
   localday:=date '2026-12-07'+(d.day-1);
   update pg_temp.sim_clock set t=(localday+time '07:00') at time zone 'America/Los_Angeles';
   shift:=gen_random_uuid();
   if extract(isodow from localday)<=5 then
     outcome:=pg_temp.erika_schedule_work_shift(shift,'erika',(localday+time '08:00') at time zone 'America/Los_Angeles',(localday+time '14:00') at time zone 'America/Los_Angeles');
     if outcome<>'saved' then raise exception 'schedule: %',outcome; end if;
   end if;
   update pg_temp.sim_clock set t=(localday+time '18:00') at time zone 'America/Los_Angeles';
   if extract(isodow from localday)<=5 then
     outcome:=pg_temp.erika_record_shift_outcome(shift,case when d.day=45 then 'missed' else 'completed' end,case when d.day<>45 then 360 end);
     if outcome<>'saved' then raise exception 'outcome: %',outcome; end if;
   end if;
   perform pg_temp.erika_settle_weekly_pay();
   replay:=pg_temp.erika_settle_weekly_pay();
   if replay<>0 then raise exception 'Duplicate payday'; end if;
   if d.day in (90,180) then
     outcome:=pg_temp.erika_record_career_event(gen_random_uuid(),'erika',case when d.day=90 then 'promotion' else 'bonus' end,
       case when d.day=90 then '{"job_title":"Shift Lead","workplace":"Coffee shop","hourly_cents":2400,"extra_bps":1000,"payday":5}' else '{"delta_cents":5000}' end::jsonb);
     if outcome<>'saved' then raise exception 'Career: %',outcome; end if;
   end if;
   select recollection into recall from (select recollection from pg_temp.erika_character_memories where character_id='erika'
     order by created_at desc limit 80) recent where recollection ilike '%Wildwood%' limit 1;
   recent_hit:=recall is not null;
   if recall is null and d.day in (30,90,180) then
     select recollection into recall from pg_temp.erika_character_memories where character_id='erika'
       and recollection ilike '%favorite%' and recollection ilike '%trail%' and recollection !~* '^Alex said: (what|when|where|which|who|how|do you|can you)\M.*\?$' order by created_at desc limit 1;
   end if;
   if recall is not null and recall not ilike '%Wildwood%' then raise exception 'Recall returned unsupported evidence'; end if;
   req:=gen_random_uuid(); lease:=gen_random_uuid();
   if not pg_temp.erika_enqueue_direct(d.message,req) then raise exception 'Enqueue'; end if;
   select target_revision into strict rev from pg_temp.erika_claim_direct(req,lease);
   if not pg_temp.erika_start_direct_attempt(lease,rev) then raise exception 'Claim'; end if;
   event:=pg_temp.erika_recent_career_milestone('erika');
   reply:=case when d.day in (30,90,180) and recall is not null then 'Wildwood. Want to walk there this weekend?' else d.reply end;
   if event is null then result:=pg_temp.erika_finish_direct_continuity(lease,rev,reply,null,d.emotion,null);
   else result:=pg_temp.erika_finish_direct_milestone(lease,rev,reply||' '||(event->>'line'),null,d.emotion,null,(event->>'id')::uuid); end if;
   if result is distinct from true then raise exception 'Commit day %',d.day; end if;
   turns:=turns+1;
   if d.photo then photos:=photos+1; end if;
   card:=pg_temp.erika_today_summary()->0; cards:=cards+1;
   if card->>'character' is distinct from 'erika' then raise exception 'Today missing'; end if;
   if d.day in (30,90,180) then
     insert into pg_temp.sim_report values(d.day,jsonb_build_object('date',localday,'turns',turns,'photoRequests',photos,'todayReads',cards,'today',card,
       'recentTrail',recent_hit,'trailRecall',recall is not null,'memories',(select count(*) from pg_temp.erika_character_memories),'beliefs',(select jsonb_object_agg(topic,stance) from pg_temp.erika_character_beliefs),
       'paydays',(select count(*) from pg_temp.erika_fictional_transactions where kind='payday'),'balance',(select balance_cents from pg_temp.erika_fictional_accounts),
       'unmentioned',(select count(*) from pg_temp.erika_career_events where mentioned_at is null),'pendingPay',(select coalesce(sum(earned_cents),0) from pg_temp.erika_work_shifts where paid_entry is null)));
   end if;
 end loop;
end $run$;
select jsonb_agg(to_jsonb(r) order by day) into report from pg_temp.sim_report r;
-- Roll back the simulation DDL and all rows, even on a pooled connection.
raise exception using errcode='ZX180',message='simulation complete';
 exception when sqlstate 'ZX180' then null;
 end;
 perform set_config('erika.simulation_report',report::text,true);
end $isolated$;
select day,result from jsonb_to_recordset(current_setting('erika.simulation_report')::jsonb)
 as checkpoints(day int,result jsonb) order by day;
