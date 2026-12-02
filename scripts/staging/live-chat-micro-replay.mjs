import {readFile} from "node:fs/promises";

// Reuse the isolated schema, clock, triggers and rollback from the six-month test.
export async function microReplay(rows){
  if(rows.length!==100 || rows.some((r,i)=>r.i!==i||r.day!==1+Math.floor(i/50)||!r.reply)) throw Error("Incomplete micro-run");
  const template=await readFile(new URL("./six-month-simulation.sql",import.meta.url),"utf8");
  const a=template.indexOf("do $run$"), b=template.indexOf("select jsonb_agg(to_jsonb(r)");
  if(a<0 || b<a) throw Error("Missing simulation transaction boundaries");
  const data=JSON.stringify(rows.map(({i,day,time,message,reply})=>({i,day,time,message,reply}))).replaceAll("'","''");
  return template.slice(0,a).replace("__PERSONA__",()=>"'"+data+"'").replace("as d(day int,message text,reply text,emotion text,photo boolean)","as d(i int,day int,time time,message text,reply text)")+
`do $run$
declare d record; localday date; shift uuid; req uuid; lease uuid; rev bigint; outcome text; card jsonb; paid int:=0;
begin
 for d in select * from pg_temp.sim_days order by i loop
   localday:=date '2026-12-10'+(d.day-1);
   update pg_temp.sim_clock set t=(localday+d.time) at time zone 'America/Los_Angeles';
   if d.i%50=0 then
     shift:=gen_random_uuid();
     outcome:=pg_temp.erika_schedule_work_shift(shift,'erika',(localday+time '08:00') at time zone 'America/Los_Angeles',(localday+time '14:00') at time zone 'America/Los_Angeles');
     if outcome<>'saved' then raise exception 'schedule %',outcome; end if;
   end if;
   req:=gen_random_uuid();lease:=gen_random_uuid();
   if not pg_temp.erika_enqueue_direct(d.message,req) then raise exception 'enqueue'; end if;
   select target_revision into strict rev from pg_temp.erika_claim_direct(req,lease);
   if not pg_temp.erika_start_direct_attempt(lease,rev) or not pg_temp.erika_finish_direct_continuity(lease,rev,d.reply,null,null,null) then raise exception 'commit %',d.i; end if;
   if d.i%50=49 then
     if pg_temp.erika_record_shift_outcome(shift,'completed',360)<>'saved' then raise exception 'shift outcome'; end if;
     paid:=pg_temp.erika_settle_weekly_pay();
     if pg_temp.erika_settle_weekly_pay()<>0 then raise exception 'duplicate payday'; end if;
     card:=pg_temp.erika_today_summary()->0;
     insert into pg_temp.sim_report values(d.day,jsonb_build_object('today',card,'paid',paid,
       'messages',(select count(*) from pg_temp.messages),'beliefs',(select jsonb_object_agg(topic,stance) from pg_temp.erika_character_beliefs),
       'careerPending',pg_temp.erika_recent_career_milestone('erika'),'balance',(select balance_cents from pg_temp.erika_fictional_accounts)));
   end if;
 end loop;
end $run$;
`+template.slice(b);
}
