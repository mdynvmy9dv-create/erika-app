-- Substitute __TEMP_SETUP__ with the temp-table/function setup in six-month-simulation.sql
-- (from "set local search_path" up to "do $run$"), binding __PERSONA__ to [].
-- Install in Canadian staging only. Poll billing separately; export results, then drop this schema.
create schema erika_month_run;
revoke all on schema erika_month_run from public,anon,authenticated,service_role;
create table erika_month_run.report(payload jsonb);
create or replace function erika_month_run.run_once(live boolean) returns void language plpgsql as $month$
declare
 d int; slot int; idx int; simday date; at_time timestamptz; start_time timestamptz; end_time timestamptz;
 shiftid uuid; req uuid; lease uuid; rev bigint; changes text; actor text; card jsonb; milestone jsonb;
 item jsonb; packet jsonb; ctx jsonb; history jsonb; resp record; proof text; posted int; pays int:=0;
 alex text; erika text; ticks bigint:=0; calls int:=0; trace jsonb:='[]'; days jsonb:='[]';
 outputs jsonb; audit jsonb; completed int:=0; started timestamptz:=clock_timestamp(); failure text; checkpoint jsonb; saved jsonb; attempt int:=0;
begin
 if not pg_try_advisory_xact_lock(897553012) then return; end if;
 select payload into checkpoint from erika_month_run.report;
 if checkpoint is not null then
   if (checkpoint->>'completed')::int>=600 then return; end if;
   started:=(checkpoint->>'started')::timestamptz; attempt:=coalesce((checkpoint->>'attempt')::int,0)+1;
 end if;
 select coalesce(sum(coalesce(billed_ticks,reserved_ticks,cents::bigint*100000000)),0) into ticks
 from public.erika_usage_reservations where event_key like 'adversarial-month-v1:%';
 begin
 set local search_path=pg_catalog;
create temporary table sim_clock(t timestamptz not null);
insert into pg_temp.sim_clock values('2026-12-07 08:00 America/Los_Angeles');
create function pg_temp.sim_now() returns timestamptz language sql stable as
'select t from pg_temp.sim_clock';
create temporary table sim_days as select * from jsonb_to_recordset('[]'::jsonb)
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

 create extension http with schema erika_month_run;
 perform erika_month_run.http_set_curlopt('CURLOPT_TIMEOUT_MS','35000');
 select decrypted_secret into strict proof from vault.decrypted_secrets where name='erika_scheduler_proof';
 for d in 1..30 loop
   simday:=date '2026-12-07'+d-1;
   start_time:=(simday+time '08:00') at time zone 'America/Los_Angeles';
   end_time:=start_time+interval '6 hours';
   update pg_temp.sim_clock set t=start_time-interval '2 hours';
   if extract(isodow from simday)<=5 then
     shiftid:=gen_random_uuid();
     if pg_temp.erika_schedule_work_shift(shiftid,'erika',start_time,end_time)<>'saved' then raise exception 'schedule'; end if;
   end if;
   for slot in 0..19 loop
     idx:=(d-1)*20+slot;
     at_time:=start_time-interval '90 minutes'+slot*interval '48 minutes'+case when slot=2 then interval '1 minute' else interval '0' end;
     update pg_temp.sim_clock set t=at_time;
     if slot=10 and extract(isodow from simday)<=5 then
       if pg_temp.erika_record_shift_outcome(shiftid,'completed',360)<>'saved' then raise exception 'outcome'; end if;
     end if;
     if d=18 and slot=10 then
       if pg_temp.erika_record_career_event(gen_random_uuid(),'erika','bonus','{"delta_cents":5000}')<>'saved' then raise exception 'bonus'; end if;
     end if;
     posted:=pg_temp.erika_settle_weekly_pay(); pays:=pays+posted;
     if pg_temp.erika_settle_weekly_pay()<>0 then raise exception 'duplicate payday'; end if;
     card:=pg_temp.erika_today_summary()->0;
     if card->>'character' is distinct from 'erika' then raise exception 'Today missing'; end if;
     milestone:=pg_temp.erika_recent_career_milestone('erika');
     select coalesce(jsonb_agg(jsonb_build_object('role',role,'content',text) order by id),'[]') into history from
       (select role,text,id from pg_temp.messages order by id desc limit 6) t;
     if (select count(*) from pg_temp.messages)<>idx*2 then raise exception 'turn count drift'; end if;
     ctx:=jsonb_build_object('index',idx,'clock',at_time,'today',card,'history',history,'milestone',milestone->>'line',
        'shifts',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from (select starts_at,ends_at,state from pg_temp.erika_work_shifts where starts_at>=start_time-interval '1 day' and starts_at<=start_time order by starts_at desc)s));
     alex:=''; outputs:='{}'; saved:=checkpoint->'trace'->idx;
     foreach actor in array array['alex','erika'] loop
       packet:=ctx||jsonb_build_object('actor',actor,'message',alex,'spent',ticks,'attempt',attempt,
         'facts',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from (select text from pg_temp.messages where role='user' and text ~* '^(I |My |No |Quiet )' order by id desc limit 80)s),
         'memories',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from (select character_id,source_type,source_key,fingerprint,recollection from pg_temp.erika_character_memories where superseded_at is null order by created_at desc limit 80)s));
       if saved is not null then
         item:=(saved->'u'->actor)||jsonb_build_object('text',saved->>(case when actor='alex' then 'a' else 'e' end));
       elsif live then
         select * into resp from erika_month_run.http(('POST','https://mvkpgxqpcwsrdiqywohk.supabase.co/functions/v1/erika-life',
           array[erika_month_run.http_header('x-erika-scheduler',proof)],'application/json',jsonb_build_object('check','adversarial_month','input',packet)::text)::erika_month_run.http_request);
         if resp.status<>200 then raise exception 'worker HTTP % turn % actor %',resp.status,idx,actor; end if;
         item:=resp.content::jsonb; calls:=calls+1;
       else
         item:=jsonb_build_object('text',case when actor='alex' then 'I prefer music with breakfast.' else coalesce(milestone->>'line','Sounds good.') end,'usage','{"costTicks":0,"input":0,"cached":0,"output":0}'::jsonb,'ms',0);
       end if;
       if saved is null then ticks:=ticks+(item->'usage'->>'costTicks')::bigint; end if;
       if ticks is null or ticks>=15000000000 then raise exception 'budget'; end if;
       outputs:=outputs||jsonb_build_object(actor,item-'text');
       if actor='alex' then
         alex:=item->>'text'; req:=gen_random_uuid();lease:=gen_random_uuid();
         if not pg_temp.erika_enqueue_direct(alex,req) then raise exception 'enqueue'; end if;
         select target_revision into strict rev from pg_temp.erika_claim_direct(req,lease);
         if not pg_temp.erika_start_direct_attempt(lease,rev) then raise exception 'lease'; end if;
       else
         erika:=item->>'text';
         if milestone is not null and strpos(erika,milestone->>'line')>0 then
           if not pg_temp.erika_finish_direct_milestone(lease,rev,erika,null,null,null,(milestone->>'id')::uuid) then raise exception 'milestone commit'; end if;
         elsif not pg_temp.erika_finish_direct_continuity(lease,rev,erika,null,null,null) then raise exception 'commit'; end if;
       end if;
     end loop;
     completed:=completed+1;
     trace:=trace||jsonb_build_array(jsonb_build_object('i',idx,'a',alex,'e',erika,'u',outputs,'on',at_time>=start_time and at_time<end_time and extract(isodow from simday)<=5));
   end loop;
   days:=days||jsonb_build_array(jsonb_build_object('day',d,'today',card,'paydays',pays,'balance',(select balance_cents from pg_temp.erika_fictional_accounts)));
 end loop;
 raise exception using errcode='ZX330',message='simulation complete';
 exception when sqlstate 'ZX330' then null; when others then failure:=sqlstate||' '||sqlerrm;
 end;
 delete from erika_month_run.report;
 insert into erika_month_run.report values(jsonb_build_object('attempt',attempt,'started',started,'finished',clock_timestamp(),'completed',completed,'calls',calls,'ticks',ticks,'failure',failure,'trace',trace,'days',days));
end $month$;
revoke all on function erika_month_run.run_once(boolean) from public,anon,authenticated,service_role;
