import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import {PGlite} from "@electric-sql/pglite";

const migration=(file)=>readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8");
const ids=Array.from({length:10},(_,n)=>"00000000-0000-4000-8000-"+String(n+1).padStart(12,"0"));

async function fixture(t,returnDb=false) {
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.messages(id bigint generated always as identity primary key,role text,type text,text text,image text,
      created_at timestamptz,source text,conversation_id text,metadata jsonb);
    create unique index fixture_message_id on public.messages((metadata->>'erika_source_id'))
      where metadata->>'erika_source_id' is not null;
    create table public.erika_diary(summary text,outfit text);
    create table public.erika_state(id integer primary key,location text,top text,bottom text,underwear text,shoes text);
    insert into public.erika_state values (1,'home',null,null,null,null);
    create table public.erika_closet(id integer primary key,current_outfit jsonb);
    insert into public.erika_closet values (1,'{"description":"Outdoor outfit"}');
    create table public.erika_visual_environments(id text primary key,name text);
    insert into public.erika_visual_environments values ('fixture-room','Fixture Room');
  `);
  for (const file of ["202611290002_life.sql","202611290016_social_threads.sql","202611290017_character_memories.sql",
    "202611290020_shared_world.sql","20261201041600_private_room_sessions.sql"]) await db.exec(await migration(file));
  const delivery=await migration("202611290006_companion_delivery.sql");
  await db.exec(delivery.slice(delivery.indexOf("create function public.erika_append_message"),delivery.indexOf("revoke all on function public.erika_reserve_budget")));
  await db.exec(`alter table public.erika_social_turns add column initiated_by_character boolean,
    add column failure_code text, add column reply_due_at timestamptz,add column reply_working_at timestamptz;
    alter table public.erika_social_turns drop constraint erika_social_turns_status_check;
    alter table public.erika_social_turns add constraint erika_social_turns_status_check check(status in ('pending','done','failed','silent'));`);
  for (const file of ["20261201090000_conversation_revision_guards.sql","20261201100000_direct_reply_queue.sql",
    "20261201100100_activity_outcomes.sql","20261201120000_world_room_validation.sql",
    "20261201222312_character_emotional_continuity.sql","20261201223732_fictional_economy.sql","20261201233501_career_paydays.sql"]) await db.exec(await migration(file));
  if(returnDb) return db;
  return async (sql, params=[]) => (await db.query(sql,params)).rows;
}

test("direct messages persist with their queue slot, survive expiry and coalesce without double delivery",async t=>{
  const q=await fixture(t);
  const enqueue=(id,text)=>q("select erika_enqueue_direct($1,$2) ok",[text,id]);
  assert.equal((await enqueue(ids[0],"Fixture first"))[0].ok,true);
  assert.equal((await enqueue(ids[0],"Fixture first"))[0].ok,false);
  const [first]=await q("select * from erika_claim_direct($1,$2)",[ids[0],ids[2]]);
  assert.equal((await q("select erika_start_direct_attempt($1,$2) ok",[ids[2],first.target_revision]))[0].ok,true);
  assert.deepEqual(await q("select * from erika_claim_direct(null,$1)",[ids[3]]),[]);
  await q("update erika_direct_reply_queue set lease_until=clock_timestamp()-interval '1 second'");
  const [recovered]=await q("select * from erika_claim_direct(null,$1)",[ids[3]]);
  assert.equal(recovered.attempts,1);
  assert.equal(recovered.first_message_id,first.first_message_id);
  assert.equal((await enqueue(ids[1],"Fixture second"))[0].ok,true);
  assert.equal((await q("select erika_finish_queued_direct($1,$2,$3) ok",[ids[3],recovered.target_revision,"obsolete"]))[0].ok,false);
  const [latest]=await q("select * from erika_claim_direct(null,$1)",[ids[4]]);
  assert.equal(latest.request_id,ids[1]);
  assert.equal(latest.first_message_id,first.first_message_id);
  assert.deepEqual((await q("select text from messages where id >= $1 order by id",[latest.first_message_id])).map(x=>x.text),
    ["Fixture first","Fixture second"]);
  assert.equal((await q("select erika_finish_queued_direct($1,$2,$3,$4) ok",[ids[4],latest.target_revision,"one reply","Fixture outfit"]))[0].ok,true);
  assert.equal((await q("select erika_finish_queued_direct($1,$2,$3) ok",[ids[4],latest.target_revision,"duplicate"]))[0].ok,false);
  assert.deepEqual((await q("select text from messages where role='assistant'")).map(row=>row.text),["one reply"]);
  assert.equal((await q("select count(*)::int count from erika_diary"))[0].count,3);
});

const activity=(id,title,state="proposed")=>({id,kind:"activity",title,detail:"Fixture",state,
  audience:["erika"],participants:["erika"],starts_at:"2001-01-01T10:00:00Z",ends_at:"2001-01-01T12:00:00Z",source:"Fixture"});

test("a non-message override invalidates in-flight direct and background decisions",async t=>{
  const q=await fixture(t);
  await q("select erika_enqueue_direct('Fixture', $1)",[ids[0]]);
  const [job]=await q("select * from erika_claim_direct(null,$1)",[ids[1]]);
  const [{version}]=await q("select version from erika_conversation_revisions where thread='life'");
  const [{created_at}]=await q("insert into erika_life_events(day,task) values('2026-11-28','background') returning created_at::text");
  await q("select * from erika_world_append($1,0)",[JSON.stringify({...activity(ids[5],"Changed location"),kind:"location"})]);
  assert.equal((await q("select erika_finish_queued_direct($1,$2,'stale') ok",[ids[1],job.target_revision]))[0].ok,false);
  assert.equal((await q("select erika_finish_life_revision($1,'2026-11-28','background',$2,'{}','[]','[]') ok",[version,created_at]))[0].ok,false);
  assert.deepEqual(await q("select text from messages where role='assistant'"),[]);
});

test("scheduled activity completion requires recorded evidence and respects cancellation and unknown attendance",async t=>{
  const q=await fixture(t);
  for (const [i,title] of [[0,"Fixture walk"],[1,"Fixture cancelled"],[2,"Fixture missed"]]) {
    await q("select * from erika_world_append($1,0)",[JSON.stringify(activity(ids[i],title))]);
  }
  await q("select * from erika_world_append($1,1)",[JSON.stringify(activity(ids[1],"Fixture cancelled","canceled"))]);
  assert.equal((await q("select erika_close_scheduled_activity($1,1) outcome",[ids[1]]))[0].outcome,null);
  assert.equal((await q("select erika_close_scheduled_activity($1,1) outcome",[ids[2]]))[0].outcome,"missed");
  assert.deepEqual(await q("select source_key from erika_character_memories"),[]);
  assert.deepEqual(await q("select source_key from erika_character_affect"),[]);
  await q(`insert into erika_room_sessions(environment_id,participants,activity,started_at,ended_at)
    values('fixture-room',array['erika'],'Fixture walk','2001-01-01T11:00:00Z','2001-01-01T11:10:00Z')`);
  assert.equal((await q("select erika_close_scheduled_activity($1,1) outcome",[ids[0]]))[0].outcome,"completed");
  assert.equal((await q("select erika_close_scheduled_activity($1,1) outcome",[ids[0]]))[0].outcome,null);
  assert.deepEqual(await q("select character_id,source_key from erika_character_memories"),[{character_id:"erika",source_key:ids[0]}]);
  assert.deepEqual(await q("select character_id,scope,source_key from erika_character_affect"),
    [{character_id:"erika",scope:"activity",source_key:ids[0]}]);
});

test("room and calendar writes reject incompatible presence and stale revisions",async t=>{
  const q=await fixture(t);
  const start=new Date(Date.now()-10*60_000).toISOString();
  const end=new Date(Date.now()+10*60_000).toISOString();
  const event={...activity(ids[1],"Fictional meeting","confirmed"),kind:"event",starts_at:start,ends_at:end};
  const [saved]=await q("select * from erika_confirm_world_schedule($1,0)",[JSON.stringify(event)]);
  assert.equal(saved.revision,1);
  assert.deepEqual(await q("select * from erika_confirm_world_schedule($1,0)",[JSON.stringify(event)]),[]);
  const open=people=>q("select * from erika_open_world_room($1,'fixture-room',$2,'Reading')",[ids[0],people]);
  assert.deepEqual(await open(["erika"]),[]);
  assert.deepEqual(await open(["mia","mia"]),[]);
  const [room]=await open(["mia"]);
  assert.deepEqual(room.participants,["mia"]);
  const incompatible={...event,id:ids[2],participants:["mia"],audience:["mia"]};
  assert.deepEqual(await q("select * from erika_confirm_world_schedule($1,0)",[JSON.stringify(incompatible)]),[]);
  await q("update erika_room_sessions set ended_at=clock_timestamp() where id=$1",[ids[0]]);
  await q("update erika_world_revisions set state='canceled' where id=$1",[ids[1]]);
  assert.equal((await q("select * from erika_open_world_room($1,'fixture-room',array['erika'],'Reading')",[ids[3]])).length,1);
  assert.deepEqual(await q("update erika_state set location='gym' returning location"),[]);
  assert.deepEqual(await q("update erika_closet set current_outfit='null'::jsonb returning current_outfit"),[]);
  await q("update erika_room_sessions set ended_at=clock_timestamp() where id=$1",[ids[3]]);
  assert.deepEqual(await q("update erika_state set location='gym' returning location"),[{location:"gym"}]);
});

test("continuity records only revision-committed provenance and isolates private and group data",async t=>{
  const q=await fixture(t);
  await q("select erika_enqueue_direct('I like black coffee.', $1)",[ids[0]]);
  const [obsolete]=await q("select * from erika_claim_direct(null,$1)",[ids[2]]);
  await q("select erika_enqueue_direct('I actually dislike black coffee.', $1)",[ids[1]]);
  const finish=(lease,revision)=>q("select erika_finish_direct_continuity($1,$2,'Got it.',null,'warm','reassure') ok",[lease,revision]);
  assert.equal((await finish(ids[2],obsolete.target_revision))[0].ok,false);
  assert.deepEqual(await q("select * from erika_character_affect"),[]);
  assert.deepEqual(await q("select * from erika_character_beliefs"),[]);
  const [latest]=await q("select * from erika_claim_direct(null,$1)",[ids[3]]);
  assert.equal((await finish(ids[3],latest.target_revision))[0].ok,true);
  assert.equal((await finish(ids[3],latest.target_revision))[0].ok,false);
  const [belief]=await q("select * from erika_character_beliefs");
  assert.equal(belief.stance,"dislikes");
  assert.equal(belief.source_type,"direct_message");
  assert.equal((await q("select text from messages where id=$1",[belief.source_key]))[0].text,"I actually dislike black coffee.");

  const [{lease}]=await q(`insert into erika_social_turns(id,thread,speaker,message,status,reply_working_at)
    values($1,'group','Mia','I prefer tea.','pending',clock_timestamp()) returning reply_working_at::text as lease`,[ids[4]]);
  const [{version}]=await q("select version from erika_conversation_revisions where thread='group'");
  const saved=await q("select * from erika_finish_social_continuity($1,$2,$3,'Good to know.','[]','curious','reflect')",
    [ids[4],lease,version]);
  assert.equal(saved.length,1);
  const read=async(person,scope)=>(await q("select erika_read_continuity($1,$2,'What do I like?') state",[person,scope]))[0].state;
  assert.deepEqual(await read("erika","group"),{signals:[],patterns:[],beliefs:[]});
  assert.deepEqual(await read("bella","private"),{signals:[],patterns:[],beliefs:[]});
  const group=await read("mia","group");
  assert.equal(group.beliefs[0].topic,"tea");
  assert.equal(group.signals[0].emotion,"curious");
  assert.equal((await read("erika","private")).beliefs[0].topic,"black coffee");
  await q("select erika_record_reported_preference('mia','private','social_message',$1,'I like tea if we are pretending.')",[ids[4]]);
  assert.equal((await read("mia","private")).beliefs.length,1);
  assert.equal((await q("select has_function_privilege('anon','erika_read_continuity(text,text,text)','execute') allowed"))[0].allowed,false);
  assert.equal((await q("select has_table_privilege('authenticated','erika_character_beliefs','select') allowed"))[0].allowed,false);
});

test("fictional estimates never debit and verified room expenses post once across aliases and retries",async t=>{
  const q=await fixture(t);
  const value=async(sql,params=[]) => (await q(sql,params))[0].result;
  const room=ids[0], world=ids[1];
  await q(`insert into erika_room_sessions(id,environment_id,participants,activity,started_at)
    values($1,'fixture-room',array['mia'],'Fixture hangout','2001-01-01T11:00:00Z')`,[room]);
  await q("select * from erika_world_append($1,0)",[JSON.stringify({...activity(world,"Fixture hangout"),
    participants:["mia","alex"],audience:["mia","alex"]})]);
  const estimate=(person,origin,key,cents,category="hangout")=>value(
    "select erika_set_fictional_cost($1,$2,$3,$4,$5) result",[person,origin,key,cents,category]);
  const post=(key,origin,id,cents,category="hangout")=>value(
    "select erika_post_fictional_entry($1,'mia','expense',$2,$3,$4,$5) result",[key,cents,origin,id,category]);
  const funds=()=>value("select balance_cents result from erika_fictional_accounts where character_id='mia'");
  const canAfford=()=>value("select erika_fictional_affordability('mia',$1,now()) result",[world]);
  assert.equal(await canAfford(),"unknown");
  assert.equal(await estimate("bella","world",world,500),"unverified");
  assert.equal(await estimate("mia","world",world,12000),"saved");
  assert.equal(await canAfford(),"unaffordable");
  assert.equal(await estimate("mia","world",world,6500),"saved");
  assert.equal(await canAfford(),"affordable");
  assert.equal(await estimate("mia","room",room,6500),"saved");
  assert.equal(await funds(),14000);
  assert.equal(await post(ids[2],"room",room,6500),"unverified");
  assert.equal(await post(ids[2],"world",world,6500),"unverified");
  await q("update erika_room_sessions set ended_at='2001-01-01T11:30:00Z' where id=$1",[room]);
  assert.equal(await post(ids[2],"world",world,6500),"unverified");
  await q("select * from erika_world_append($1,1)",[JSON.stringify({...activity(world,"Fixture hangout","completed"),
    participants:["mia","alex"],audience:["mia","alex"]})]);
  assert.equal(await post(ids[2],"world",world,6400),"estimate_changed");
  assert.equal(await post(ids[2],"world",world,6500,"gift"),"estimate_changed");
  assert.equal(await post(ids[2],"world",world,6500),"posted");
  assert.equal(await post(ids[2],"world",world,6500),"already_posted");
  assert.equal(await post(ids[3],"world",world,6500),"already_posted");
  assert.equal(await post(ids[3],"room",room,6500),"settled");
  assert.equal(await funds(),7500);
  assert.equal(await estimate("mia","world",world,6500),"settled");

  await q(`insert into erika_room_sessions(id,environment_id,participants,activity,started_at,ended_at)
    values($1,'fixture-room',array['mia'],'Gift delivery','2001-01-01T13:00:00Z','2001-01-01T13:30:00Z')`,[ids[4]]);
  assert.equal(await estimate("mia","room",ids[4],4000,"gift"),"saved");
  assert.equal(await post(ids[5],"room",ids[4],4000,"gift"),"unaffordable");
  assert.equal(await post(ids[5],"room",ids[4],4000,"gift"),"unaffordable");
  assert.equal(await funds(),7500);
  assert.equal(await value("select count(*)::int result from erika_fictional_transactions where kind='expense'"),1);
});

test("fictional allowance replays are idempotent and account balances constrain payable expenses",async t=>{
  const q=await fixture(t);
  const funds=async()=> (await q("select balance_cents from erika_fictional_accounts where character_id='mia'"))[0].balance_cents;
  const credit=async(cents)=>(await q("select erika_post_fictional_entry($1,'mia','allowance',$2) result",[ids[0],cents]))[0].result;
  assert.equal(await credit(500),"posted");
  assert.equal(await credit(500),"already_posted");
  assert.equal(await credit(501),"conflict");
  assert.equal(await funds(),14500);
  await q("update erika_fictional_accounts set monthly_limit_cents=20000 where character_id='mia'");
  await q(`insert into erika_room_sessions(id,environment_id,participants,activity,started_at,ended_at)
    values($1,'fixture-room',array['mia'],'Recorded activity','2001-01-01T13:00:00Z','2001-01-01T13:30:00Z')`,[ids[1]]);
  await q("select erika_set_fictional_cost('mia','room',$1,15000,'activity')",[ids[1]]);
  assert.equal((await q("select erika_post_fictional_entry($1,'mia','expense',15000,'room',$2,'activity') result",[ids[2],ids[1]]))[0].result,
    "unaffordable");
  assert.equal(await funds(),14500);
  const [permissions]=await q(`select has_table_privilege('authenticated','erika_fictional_accounts','select') account,
    has_table_privilege('anon','erika_fictional_transactions','select') ledger,
    has_table_privilege('service_role','erika_fictional_transactions','update') edit_ledger,
    has_function_privilege('anon','erika_fictional_spending_signal(text)','execute') signal`);
  assert.deepEqual(permissions,{account:false,ledger:false,edit_ledger:false,signal:false});
});

test("validated shift duration, weekly pay, and zero accrual on missed or canceled shifts",async t=>{
  const q=await fixture(t);
  const insert=async (id,start,end)=>q(`insert into erika_work_shifts(id,character_id,starts_at,ends_at,job_title,workplace,hourly_cents,extra_bps,payday)
    values($1,'erika',$2,$3,'Barista','Coffee shop',1850,1000,5)`,[id,start,end]);
  for (const [i,hour] of [[0,10],[1,13],[2,16]]) {
    await insert(ids[i],`2001-01-01T${hour}:00:00Z`,`2001-01-01T${hour+2}:00:00Z`);
  }
  const outcome=async (id,state,minutes=null)=>(await q("select erika_record_shift_outcome($1,$2,$3) result",[id,state,minutes]))[0].result;
  assert.equal(await outcome(ids[0],"completed",121),"invalid");
  assert.equal(await outcome(ids[0],"completed",120),"saved");
  assert.equal(await outcome(ids[0],"completed",120),"already_recorded");
  assert.equal(await outcome(ids[1],"missed"),"saved");
  assert.equal(await outcome(ids[2],"canceled"),"saved");
  assert.equal(await outcome(ids[2],"completed",120),"conflict");
  const overview=async()=>(await q("select erika_pay_overview() data"))[0].data.find(row=>row.character_id==="erika");
  assert.equal((await overview()).pending_cents,4070);
  assert.equal((await overview()).next_due,"2001-01-05");
  assert.equal((await q("select erika_settle_weekly_pay() paid"))[0].paid,1);
  assert.equal((await q("select erika_settle_weekly_pay() paid"))[0].paid,0);
  assert.equal((await overview()).pending_cents,0);
  assert.equal((await q("select balance_cents from erika_fictional_accounts where character_id='erika'"))[0].balance_cents,39070);
  assert.deepEqual(await q("select delta_cents,pay_date::text from erika_fictional_transactions where kind='payday'"),
    [{delta_cents:4070,pay_date:"2001-01-05"}]);
  await insert(ids[3],"2001-01-03T16:00:00Z","2001-01-03T18:00:00Z");
  assert.equal(await outcome(ids[3],"completed",60),"saved");
  assert.equal((await overview()).next_due,"2001-01-12");
});

test("career milestones update future rates, add emotion, and acknowledge only after a valid revision commit",async t=>{
  const q=await fixture(t);
  const updated={job_title:"Shift Lead",workplace:"Coffee shop",hourly_cents:2400,extra_bps:1000,payday:5};
  const shiftStart=new Date(Date.now()+60*60000).toISOString(),shiftEnd=new Date(Date.now()+180*60000).toISOString();
  assert.equal((await q("select erika_schedule_work_shift($1,'erika',$2,$3) result",[ids[9],shiftStart,shiftEnd]))[0].result,"saved");
  const promote=async()=> (await q("select erika_record_career_event($1,'erika','promotion',$2) result",[ids[0],JSON.stringify(updated)]))[0].result;
  assert.equal(await promote(),"saved");
  assert.equal(await promote(),"already_recorded");
  assert.equal((await q("select hourly_cents from erika_work_shifts where id=$1",[ids[9]]))[0].hourly_cents,2400);
  assert.deepEqual(await q("select character_id,source_type,emotion from erika_character_affect"),
    [{character_id:"erika",source_type:"career",emotion:"relieved"}]);
  const milestone=async()=> (await q("select erika_recent_career_milestone('erika') item"))[0].item;
  const [{item:other}]=await q("select erika_recent_career_milestone('mia') item");assert.equal(other,null);
  const event=await milestone();
  assert.equal(event.id,ids[0]);
  await q("select erika_enqueue_direct('How was work?', $1)",[ids[1]]);
  const [lease]=await q("select * from erika_claim_direct(null,$1)",[ids[2]]);
  const commit=async (rev,line)=>(await q("select erika_finish_direct_milestone($1,$2,$3,null,null,null,$4) ok",[ids[2],rev,line,ids[0]]))[0].ok;
  assert.equal(await commit(+lease.target_revision-1,event.line),false);
  assert.equal(await commit(lease.target_revision,"Something else"),false);
  assert.ok(await milestone());
  assert.equal(await commit(lease.target_revision,event.line),true);
  assert.equal(await milestone(),null);
  assert.equal(await commit(lease.target_revision,event.line),false);
  const bonus=async (key,kind,cents)=>(await q("select erika_record_career_event($1,'erika',$2,$3) result",
    [key,kind,JSON.stringify({delta_cents:cents})]))[0].result;
  assert.equal(await bonus(ids[4],"bonus",1000),"saved");
  assert.equal(await bonus(ids[4],"bonus",1000),"already_recorded");
  assert.equal(await bonus(ids[5],"adjustment",-200),"saved");
  assert.equal((await q("select balance_cents from erika_fictional_accounts where character_id='erika'"))[0].balance_cents,35800);
  assert.equal((await q("select emotion from erika_character_affect where source_key=$1",[ids[5]]))[0].emotion,"concerned");
});

test("Today is a read-only projection of selected persisted fields and respects world audiences",async t=>{
  const q=await fixture(t);
  await q("select erika_record_reported_preference('mia','private','social_message','private-source','I like secret pastries.')");
  const start=new Date(Date.now()+300000).toISOString(), end=new Date(Date.now()+1800000).toISOString();
  await q("select * from erika_world_append($1,0)",[JSON.stringify({...activity(ids[0],"Hidden appointment","confirmed"),
    participants:["mia"],audience:["mia"],starts_at:start,ends_at:end})]);
  await q("select erika_record_career_event($1,'mia','bonus',$2)",[ids[1],JSON.stringify({delta_cents:500})]);
  const first=await q("select erika_today_summary() data");
  assert.deepEqual(await q("select erika_today_summary() data"),first);
  const payload=JSON.stringify(first);
  assert.doesNotMatch(payload,/secret pastries|Hidden appointment|private-source|coping|balance_cents|500/);
  assert.match(payload,/Work bonus/);
  assert.equal((await q("select count(*)::int n from erika_career_events where mentioned_at is null"))[0].n,1);
  assert.equal((await q("select has_function_privilege('authenticated','erika_today_summary()','execute') allowed"))[0].allowed,false);
});

test("a pending career milestone cannot be consumed by a group reply",async t=>{
  const q=await fixture(t);
  await q("select erika_record_career_event($1,'mia','bonus',$2)",[ids[0],JSON.stringify({delta_cents:500})]);
  const [{event}]=await q("select erika_recent_career_milestone('mia') event");
  const insert=async (id,thread)=>(await q(`insert into erika_social_turns(id,thread,speaker,message,status,reply_working_at)
    values($1,$2,'Mia','How was work?','pending',clock_timestamp()) returning reply_working_at::text as lease`,[id,thread]))[0].lease;
  const complete=async(id,thread,lease)=>{
    const [{version}]=await q("select version from erika_conversation_revisions where thread=$1",[thread]);
    return q("select * from erika_finish_social_milestone($1,$2,$3,$4,'[]',null,null,$5)",[id,lease,version,event.line,ids[0]]);
  };
  assert.deepEqual(await complete(ids[1],"group",await insert(ids[1],"group")),[]);
  assert.ok((await q("select erika_recent_career_milestone('mia') event"))[0].event);
  assert.equal((await complete(ids[2],"mia",await insert(ids[2],"mia"))).length,1);
  assert.equal((await q("select erika_recent_career_milestone('mia') event"))[0].event,null);
});

test("six simulated months commit private turns, settle pay once and isolate household state",async t=>{
  const {sixMonthPersona}=await import("../supabase/functions/erika-life/six-month-persona.ts");
  const db=await fixture(t,true);
  const template=await readFile(new URL("../scripts/staging/six-month-simulation.sql",import.meta.url),"utf8");
  const sql=template.replace("__PERSONA__","'"+JSON.stringify(sixMonthPersona()).replaceAll("'","''")+"'");
  await db.exec("begin");
  try {
    const run=await db.exec(sql);
    const rows=run.at(-1).rows;
    assert.deepEqual(rows.map(x=>x.day),[30,90,180]);
    assert.equal(rows[2].result.turns,180);
    assert.equal(rows[2].result.photoRequests,8);
    assert.equal(rows[2].result.paydays,26);
    assert.equal(rows[2].result.unmentioned,0);
    assert.equal(rows[2].result.beliefs["quiet mornings"],"dislikes");
    assert.equal(rows[0].result.trailRecall,true);
    assert.equal(rows[2].result.recentTrail,false);
    assert.equal(rows[2].result.trailRecall,true);
    assert.equal((await db.query("select count(*)::int n from public.messages")).rows[0].n,0);
  } finally {await db.exec("rollback");}
});

test("Today hides private peer rooms and preserves Alex-visible and unlinked rooms",async t=>{
  const db=await fixture(t,true);
  for(const file of ["20261203090000_conversation_membership.sql","20261203090200_today_thread_visibility.sql"])
    await db.exec(await migration(file));
  await db.query(`insert into erika_room_sessions(id,environment_id,participants,activity,started_at,thread_id)
    values($1,'fixture-room',array['mia'],'Room activity',clock_timestamp()-interval '1 minute','erika-mia')`,[ids[0]]);
  const card=async()=>(await db.query("select erika_today_summary() data")).rows[0].data.find(row=>row.character==="mia");
  assert.equal((await card()).activity,null);
  assert.equal((await card()).place,null);
  for(const thread of ["group",null]){
    await db.query("update erika_room_sessions set thread_id=$1 where id=$2",[thread,ids[0]]);
    assert.equal((await card()).activity,"Room activity");
    assert.ok((await card()).place);
  }
});

test("peer queue reuses lease and revision checks and rejects outsiders and concurrent pending turns",async t=>{
  const db=await fixture(t,true);
  for(const file of ["20261203090000_conversation_membership.sql","20261203090100_peer_disclosure.sql","20261203090400_peer_queue.sql"])
    await db.exec(await migration(file));
  const insert=(id,speaker)=>db.query(`insert into erika_social_turns(id,thread,author,speaker,message,reply_working_at)
    values($1,'erika-mia','erika',$2,'Hello',clock_timestamp()) returning reply_working_at::text lease`,[id,speaker]);
  await assert.rejects(insert(ids[0],"Bella"),/constraint/);
  const {rows:[{lease}]}=await insert(ids[0],"Mia");
  await assert.rejects(insert(ids[1],"Mia"),/Peer turn limit/);
  const {rows}=await db.query("select * from erika_finish_social_revision($1,$2,1,'Hi','[]')",[ids[0],lease]);
  assert.equal(rows[0].reply,"Hi");
});

test("peer emotions persist by character and counterpart and decay within the thread",async t=>{
  const db=await fixture(t,true);
  for(const file of ["20261203090000_conversation_membership.sql","20261203090100_peer_disclosure.sql","20261203090400_peer_queue.sql","20261203090500_thread_emotion.sql"])
    await db.exec(await migration(file));
  await db.query(`insert into erika_social_turns(id,thread,author,speaker,message,status,reply)
    values($1,'erika-mia','mia','Erika','What happened?','done',
    'I feel jealous. I am angry. I am happy. I love you.')`,[ids[0]]);
  const recall=async(thread,actor,target)=>(await db.query("select * from erika_read_thread_emotions($1,$2,$3)",[thread,actor,target])).rows;
  assert.deepEqual((await recall("erika-mia","erika","mia")).map(row=>row.emotion).sort(),["anger","happiness","jealousy","love"]);
  assert.deepEqual(await recall("group","erika","mia"),[]);
  assert.deepEqual(await recall("erika-mia","mia","erika"),[]);
  await db.exec("update erika_thread_emotions set updated_at=now()-interval '21 hours'");
  assert.deepEqual(await recall("erika-mia","erika","mia"),[]);
});

test("committed replies track intentions for all three personas without crossing audiences",async t=>{
  const db=await fixture(t,true);
  for(const file of ["20261203090000_conversation_membership.sql","20261203090100_peer_disclosure.sql","20261203090400_peer_queue.sql","20261203090500_thread_emotion.sql"])
    await db.exec(await migration(file));
  for(const [index,thread,speaker,author] of [[0,"erika-mia","Erika","mia"],[1,"erika-bella","Bella","erika"],[2,"bella-mia","Mia","bella"]]){
    const recall=async scope=>(await db.query("select * from erika_read_thread_intentions($1,$2,$3)",[scope,speaker.toLowerCase(),author])).rows;
    for(const [offset,line,state] of [[0,"I need to talk. I feel happy.","active"],[3,"I have class.","stalled"],[6,"I feel reassured.","fulfilled"]]){
      await db.query("insert into erika_social_turns(id,thread,author,speaker,message,status,reply) values($1,$2,$3,$4,'Hello','done',$5)",[ids[index+offset],thread,author,speaker,line]);
      assert.deepEqual(await recall(thread),[{kind:"need",state}]);
      assert.deepEqual(await recall("group"),[]);
    }
  }
});

test("observer rolls back all eight real queue commits while keeping external usage accounting",async t=>{
  for(const [name,value] of [["SUPABASE_URL","https://mvkpgxqpcwsrdiqywohk.supabase.co"],["SUPABASE_SECRET_KEY","sb_secret_fixture"]]){
    const previous=process.env[name];
    process.env[name]=value;
    t.after(()=>{if(previous===undefined) delete process.env[name]; else process.env[name]=previous;});
  }
  const {observeInRollback}=await import("../scripts/staging/observer-transaction.mjs");
  const {withObserverStorage}=await import("../scripts/staging/observer-storage.mjs");
  const {resolveSocialReply}=await import("../lib/social-reply-worker.ts");
  const {resolveDirectReply}=await import("../lib/direct-reply-worker.ts");
  t.mock.method(globalThis,"fetch",async(input,options)=>{
    const url=new URL(input);
    assert.equal(url.hostname,"mvkpgxqpcwsrdiqywohk.supabase.co");
    assert.equal(options?.method,undefined);
    const table=url.pathname.split("/").at(-1);
    assert.ok(["erika_model_routes","erika_state","erika_wardrobe","erika_profile"].includes(table),table);
    return Response.json(table==="erika_state"?[{location:"home",name_for_user:"Alex",top:"Shirt",bottom:"Jeans"}]:[]);
  });
  const db=await fixture(t,true);
  for(const file of ["20261203090000_conversation_membership.sql","20261203090100_peer_disclosure.sql","20261203090400_peer_queue.sql","20261203090500_thread_emotion.sql","20261203090600_affect_clock.sql","20261203090700_observer_state.sql","20261203090800_conversational_emotions.sql","20261203090900_casual_affect.sql","20261203091000_structured_turn_state.sql"])
    await db.exec(await migration(file));
  await db.exec("alter table erika_visual_environments add column description text, add column revision integer; alter table erika_closet add column revision integer default 0, add column catalog jsonb default '[]'; create table erika_character_outreach(character_id text, day date); alter table erika_character_memories add column superseded_at timestamptz");
  const ledger=new PGlite();
  t.after(()=>ledger.close());
  await ledger.exec("create table observer_usage(turn_index integer primary key,ticks bigint not null)");
  const routes=[["main","Erika","alex"],["bella","Bella","alex"],["mia","Mia","alex"],["group","Erika","alex"],
    ["peer","Mia","bella"],["erika-mia","Erika","mia"],["bella-mia","Bella","mia"],["erika-bella","Erika","bella"]];
  const snapshot=async()=>(await db.query(`select
    (select count(*) from messages) messages,
    (select count(*) from erika_social_turns) turns,
    (select count(*) from erika_thread_emotions) emotions,
    (select count(*) from erika_thread_intentions) intentions,
    (select count(*) from erika_peer_memories) memories,
    (select count(*) from erika_peer_disclosures) disclosures,
    (select jsonb_object_agg(thread,version) from erika_conversation_revisions) revisions`)).rows[0];
  const packet={affect:{kind:"happiness",intensity:40},intention:{action:"open",summary:"Check in later"}};
  const baseline=await snapshot();
  const report=await observeInRollback(db,routes.map((route,i)=>({route,i})),{
    maxTicks:8,reserve:()=>1,infer:async()=>({reply:"That sounds great. I’ll check in later.",ticks:1}),
    recordUsage:async({i},ticks)=>ledger.query("insert into observer_usage values ($1,$2)",[i,ticks]),
    commit:async(conn,{route:[thread,speaker,author],i},reply)=>{
      await conn.query("select set_config('erika.observer_clock',$1,true)",[new Date(Date.UTC(2026,11,7+i,19)).toISOString()]);
      if(thread==="main"){
        await conn.query("select erika_enqueue_direct('Hello',$1)",[ids[i]]);
        const result=await withObserverStorage(conn,()=>resolveDirectReply(ids[i],new Date(Date.UTC(2026,11,7+i,19)),async(_task,prompt)=>{
          assert.match(prompt[0].content,/You are Erika/);
          return {content:JSON.stringify({type:"text",message:reply,...packet})};
        }));
        assert.deepEqual(result,{type:"text",message:reply});
      }else{
        const date=new Date(Date.UTC(2026,11,7+i,19));
        const {rows:[turn]}=await conn.query(`insert into erika_social_turns(id,thread,author,speaker,message,reply_due_at)
          values($1,$2,$3,$4,'Hello',$5) returning *`,[ids[i],thread,author,speaker,date.toISOString()]);
        assert.equal(await withObserverStorage(conn,()=>resolveSocialReply(turn,date,async(_task,prompt)=>{
          assert.match(prompt[0].content,new RegExp(speaker));
          if(speaker==="Erika" && author!=="alex") {
            assert.match(prompt[0].content,new RegExp("Talk to "+author));
            assert.doesNotMatch(prompt[0].content,/already share a home|affectionate with Alex/i);
          }
          return {content:JSON.stringify({reply,...packet})};
        })),true);
        assert.equal((await conn.query("select reply from erika_social_turns where id=$1",[ids[i]])).rows[0].reply,reply);
      }
      const stamp=new Date(Date.UTC(2026,11,7+i,19)).toISOString();
      const revision=(await conn.query("select updated_at from erika_conversation_revisions where thread=$1",[thread==="main"?"erika":thread])).rows[0];
      assert.equal(new Date(revision.updated_at).toISOString(),stamp);
      if(thread==="main"){
        const rows=(await conn.query("select created_at from messages where conversation_id='main'")).rows;
        assert.equal(rows.length,2);
        assert.ok(rows.every(row=>new Date(row.created_at).toISOString()===stamp));
      }
      const actor=speaker.toLowerCase();
      const emotions=(await conn.query("select * from erika_read_thread_emotions($1,$2,$3)",[thread,actor,author])).rows;
      const intentions=(await conn.query("select * from erika_read_thread_intentions($1,$2,$3)",[thread,actor,author])).rows;
      const memories=(await conn.query("select id,confidential from erika_peer_memories where thread_id=$1 and turn_id=$2",[thread,ids[i]])).rows;
      const disclosures=[];
      for(const memory of memories){
        const share=async()=>(await conn.query("select erika_disclose_peer_memory($1,$2,'group') id",[memory.id,actor])).rows[0].id;
        disclosures.push({origin:memory.id,blocked:await share()});
        await conn.query("update erika_peer_memories set confidential=false where id=$1",[memory.id]);
        disclosures.at(-1).permitted=await share();
      }
      const state=await snapshot();
      await conn.query("select set_config('erika.observer_clock',$1,true)",[new Date(Date.UTC(2026,11,7+i,21)).toISOString()]);
      const decayed=(await conn.query("select * from erika_read_thread_emotions($1,$2,$3)",[thread,actor,author])).rows;
      assert.deepEqual(decayed,[{emotion:"happiness",intensity:38}]);
      return {thread,actor,author,reply,emotions,decayed,intentions,memories,disclosures,state};
    },
  });
  assert.equal(report.turns.length,8);
  assert.equal(report.turns.at(-1).state.intentions,8);
  for(const turn of report.turns){
    assert.deepEqual(turn.emotions,[{emotion:"happiness",intensity:40}]);
    assert.deepEqual(turn.intentions,[{kind:"want",state:"active"}]);
  }
  assert.equal(report.turns.slice(4).every(turn=>turn.memories.length===1 && turn.memories[0].confidential),true);
  assert.equal((await ledger.query("select sum(ticks)::int total from observer_usage")).rows[0].total,8);
  await ledger.exec("drop table observer_usage");
  assert.ok(report.turns.slice(4).every(turn=>turn.disclosures.every(item=>item.blocked===null && item.permitted)));
  assert.deepEqual(await snapshot(),baseline);
});

test("separate Bella canaries persist disclosure decisions, timed affect and fulfilled intention until rollback",async t=>{
  const db=await fixture(t,true);
  const {readdir}=await import("node:fs/promises");
  for(const name of (await readdir(new URL("../supabase/migrations/",import.meta.url))).filter(n=>n.startsWith("2026120309")).sort())
    await db.exec(await migration(name));
  const rows=async(sql,args=[])=>(await db.query(sql,args)).rows;
  const clock=hour=>rows("select set_config('erika.observer_clock', $1,true)",[new Date(Date.UTC(2026,11,7,19+hour)).toISOString()]);
  const turn=async(id,message,state)=>{
    await rows("insert into erika_social_turns(id,thread,speaker,author,message) values($1,'bella','Bella','alex',$2)",[id,message]);
    await rows("select set_config('erika.turn_state',$1,true)",[JSON.stringify(state)]);
    await rows("update erika_social_turns set status='done', reply='I just want to sleep' where id=$1",[id]);
  };
  const secret="Keep this between us: I’m planning a surprise Friday dinner for Erika at Mothlight.";
  const tip="You can share: the weekend farmers market opens at nine.";
  await db.exec("begin");
  await clock(0);
  await turn(ids[0],secret,{affect:{kind:"warmth",intensity:55},intention:{action:"open",summary:"Call later"}});
  await clock(1);
  await turn(ids[1],tip,{});
  assert.deepEqual(await rows("select recollection from erika_read_peer_memory('bella','bella')"),[{recollection:tip},{recollection:secret}]);
  for(const [id,permitted] of [[ids[0],false],[ids[1],true]]){
    const [decision]=await rows("select erika_disclose_peer_memory(id,'bella','bella-mia') is not null as permitted from erika_peer_memories where turn_id=$1",[id]);
    assert.equal(decision.permitted,permitted);
  }
  assert.deepEqual(await rows("select outcome from erika_peer_disclosures order by outcome"),[{outcome:"permitted"},{outcome:"withheld"}]);
  assert.deepEqual(await rows("select recollection from erika_read_peer_memory('bella-mia','mia')"),[{recollection:tip}]);
  await clock(24);
  assert.deepEqual(await rows("select * from erika_read_thread_emotions('bella','bella','alex')"),[{emotion:"warmth",intensity:31}]);
  await clock(30);
  assert.deepEqual(await rows("select state from erika_read_thread_intentions('bella','bella','alex')"),[{state:"active"}]);
  assert.deepEqual(await rows("select expires_at=erika_affect_clock()+interval '42 hours' as ttl from erika_thread_intentions"),[{ttl:true}]);
  await turn(ids[2],"Did you call?",{intention:{action:"fulfill",summary:"Call later"}});
  assert.deepEqual(await rows("select state,fulfilled_at=erika_affect_clock() as stamped from erika_thread_intentions"),[{state:"fulfilled",stamped:true}]);
  await db.exec("rollback");
  for(const table of ["erika_social_turns","erika_peer_disclosures","erika_peer_memories","erika_thread_emotions","erika_thread_intentions"])
    assert.equal((await rows("select count(*)::int n from "+table))[0].n,0);
});
