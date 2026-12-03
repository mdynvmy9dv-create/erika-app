import assert from "node:assert/strict";
import {test} from "node:test";
import {isThreadMember,threadMembers} from "../lib/conversation-audience.ts";

test("Alex can see exactly the four legacy conversations",()=>{
  assert.deepEqual(Object.keys(threadMembers).filter(thread=>isThreadMember(thread,"alex")),
    ["main","bella","mia","group"]);
});

test("peer membership excludes outsiders and unregistered threads",()=>{
  assert.equal(isThreadMember("bella-mia","erika"),false);
  assert.equal(isThreadMember("erika-mia","bella"),false);
  assert.equal(isThreadMember("erika-bella","mia"),false);
  assert.equal(isThreadMember("peer","mia"),true);
  assert.equal(isThreadMember("peer","alex"),false);
  assert.equal(isThreadMember("__proto__","alex"),false);
});

test("database registry matches application membership and denies client access",async()=>{
  const {PGlite}=await import("@electric-sql/pglite");
  const {readFile}=await import("node:fs/promises");
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role;");
    await db.exec(await readFile(new URL("../supabase/migrations/20261203090000_conversation_membership.sql",import.meta.url),"utf8"));
    const {rows}=await db.query("select thread_id,participant from erika_conversation_members");
    const expected=Object.entries(threadMembers).flatMap(([id,members])=>members.map(member=>id+":"+member));
    assert.deepEqual(rows.map(row=>row.thread_id+":"+row.participant).sort(),expected.sort());
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from erika_conversation_members"),/permission denied/);
  } finally {
    await db.close();
  }
});

test("Alex thread pagination rejects peer threads before storage access",async t=>{
  const {pageSocialThread}=await import("../lib/social-thread-page.ts");
  t.mock.method(globalThis,"fetch",()=>assert.fail("peer history must never be queried"));
  for(const thread of ["peer","erika-mia","bella-mia","erika-bella"]){
    assert.deepEqual((await pageSocialThread(thread)).turns,[]);
  }
});

test("disclosure requires ownership, destination membership, and non-confidentiality",async()=>{
  const {PGlite}=await import("@electric-sql/pglite");
  const {readFile}=await import("node:fs/promises");
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create table erika_social_turns(id uuid primary key, thread text not null);");
    for(const name of ["20261203090000_conversation_membership.sql","20261203090100_peer_disclosure.sql"])
      await db.exec(await readFile(new URL("../supabase/migrations/"+name,import.meta.url),"utf8"));
    const turn="00000000-0000-4000-8000-000000000001";
    await db.query("insert into erika_social_turns values ($1,'erika-mia')",[turn]);
    await assert.rejects(db.query("insert into erika_peer_memories(thread_id,character_id,turn_id,recollection) values ('group','mia',$1,'Wrong thread')",[turn]),/foreign key/);
    const {rows:[{id}]}=await db.query("insert into erika_peer_memories(thread_id,character_id,turn_id,recollection) values ('erika-mia','mia',$1,'Fixture') returning id",[turn]);
    const share=async(source,destination)=>(await db.query("select erika_disclose_peer_memory($1,$2,$3) as id",[id,source,destination])).rows[0].id;
    const recall=async(thread,viewer)=>(await db.query("select * from erika_read_peer_memory($1,$2)",[thread,viewer])).rows;
    assert.deepEqual(await recall("erika-mia","alex"),[]);
    assert.deepEqual(await recall("group","alex"),[]);
    assert.deepEqual(await recall("erika-mia","mia"),[{recollection:"Fixture",learned_from:null}]);
    assert.equal(await share("mia","group"),null);
    await db.query("update erika_peer_memories set confidential=false where id=$1",[id]);
    assert.equal(await share("erika","group"),null);
    assert.equal(await share("mia","erika-bella"),null);
    assert.ok(await share("mia","group"));
    assert.deepEqual(await recall("group","alex"),[{recollection:"Fixture",learned_from:id}]);
    assert.equal(await share("mia","group"),null);
    const correct=async(owner,thread)=>(await db.query("select erika_supersede_peer_memory($1,$2,$3,$4,'Corrected') as id",[id,owner,thread,turn])).rows[0].id;
    assert.equal(await correct("mia","group"),null);
    assert.equal(await correct("erika","erika-mia"),null);
    assert.ok(await correct("mia","erika-mia"));
    assert.equal(await correct("mia","erika-mia"),null);
    assert.deepEqual(await recall("erika-mia","mia"),[{recollection:"Corrected",learned_from:null}]);
    assert.deepEqual(await recall("group","alex"),[{recollection:"Fixture",learned_from:id}]);
    assert.deepEqual((await db.query("select learned_from, receiving_thread_id from erika_peer_disclosures")).rows,[{learned_from:id,receiving_thread_id:"group"}]);
  } finally {
    await db.close();
  }
});

test("inbox capture honors Alex membership even if a peer inbox row exists",async()=>{
  const {PGlite}=await import("@electric-sql/pglite");
  const {readFile}=await import("node:fs/promises");
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table erika_inbox(thread text primary key,received int default 0,preview text,preview_at timestamptz);
      create table erika_social_turns(thread text,status text,message text,reply text);
      insert into erika_inbox(thread) values ('group'),('erika-mia');
    `);
    for(const name of ["20261203090000_conversation_membership.sql","20261203090300_inbox_thread_visibility.sql"])
      await db.exec(await readFile(new URL("../supabase/migrations/"+name,import.meta.url),"utf8"));
    await db.exec(`
      create trigger capture after insert on erika_social_turns for each row execute function erika_capture_inbox();
      insert into erika_social_turns values ('group','done','hello','visible'),('erika-mia','done','hello','private');
    `);
    assert.deepEqual((await db.query("select thread,received,preview from erika_inbox order by thread")).rows,[
      {thread:"erika-mia",received:0,preview:null},{thread:"group",received:1,preview:"visible"},
    ]);
  } finally {
    await db.close();
  }
});
