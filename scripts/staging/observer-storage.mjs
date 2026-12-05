import {withCompanionStorage} from "../../lib/companion-storage.ts";

const rpcShapes=new Map([
  ["erika_claim_direct","rows"],
  ["erika_release_direct","scalar"],
  ["erika_finish_direct_milestone","scalar"],
  ["erika_finish_social_continuity","rows"],
  ["erika_finish_social_milestone","rows"],
  ["erika_read_continuity","scalar"],
  ["erika_recent_career_milestone","scalar"],
  ["erika_fictional_spending_signal","scalar"],
  ["erika_today_summary","scalar"],
  ["erika_start_direct_attempt","scalar"],
  ["erika_finish_direct_continuity","scalar"],
  ["erika_finish_social_revision","rows"],
  ["erika_read_peer_memory","rows"],
  ["erika_peer_disclosure_candidates","rows"],
  ["erika_read_thread_emotions","rows"],
  ["erika_read_thread_intentions","rows"],
  ["erika_disclose_peer_memory","scalar"],
]);

export function withObserverStorage(connection, run) {
  return withCompanionStorage(observerStorage(connection),run);
}

export function observerStorage(connection){
  return async(path,options)=>{
    if (!path.startsWith("rpc/")) return queryTable(connection,path,options);
    const name=path.startsWith("rpc/") ? path.slice(4) : "";
    if(options.method!=="POST" || !rpcShapes.has(name)) throw Error("Unsupported observer storage operation: "+path.split("?")[0]);
    const args=Object.entries(JSON.parse(options.body ?? "{}"));
    if(args.some(([key])=>!/^[a-z_][a-z_0-9]*$/.test(key))) throw Error("Invalid observer RPC argument");
    const call="public."+name+"("+args.map(([key],i)=>key+" => $"+(i+1)).join(",")+")";
    const rows=rpcShapes.get(name)==="rows";
    const result=await connection.query(rows ? "select * from "+call : "select "+call+" as value",
      args.map(([,value])=>value!==null && typeof value==="object" ? JSON.stringify(value) : value));
    return rows ? result.rows : result.rows[0]?.value;
  };
}

const tables=new Set(["messages","erika_social_turns","erika_conversation_revisions","erika_work_shifts","erika_world_current",
  "erika_character_memories","erika_character_outreach","erika_model_routes","erika_state",
  "erika_room_sessions","erika_closet","erika_wardrobe","erika_profile","erika_diary","erika_imported_memories","erika_life_events","erika_visual_environments"]);
const identifier=value=>{
  if(!/^[a-z_][a-z_0-9]*$/.test(value)) throw Error("Invalid observer identifier");
  return '"'+value+'"';
};

async function queryTable(connection,path,options){
  const [table,query]=path.split("?");
  const method=options.method ?? "GET";
  if(!tables.has(table) || (method!=="GET" && !(method==="PATCH" && table==="erika_social_turns")))
    throw Error("Unsupported observer table operation");
  const params=new URLSearchParams(query);
  const args=[];
  const bind=value=>"$"+args.push(value);
  const filter=(key,value)=>{
    const dot=value.indexOf(".");
    const op=value.slice(0,dot);
    const operand=value.slice(dot+1);
    const column=identifier(key);
    if(op==="is" && ["null","false","true"].includes(operand)) return column+" is "+operand;
    if(op==="in" && operand.startsWith("(") && operand.endsWith(")"))
      return column+" in ("+operand.slice(1,-1).split(",").map(bind).join(",")+")";
    if(op==="cs") return column+" @> "+bind(operand);
    const operators=new Map([["eq","="],["ilike"," ilike "],["lt","<"],["lte","<="],["gt",">"],["gte",">="]]);
    if(!operators.has(op)) throw Error("Unsupported observer filter");
    return column+operators.get(op)+bind(operand);
  };
  const conditions=[];
  for(let [key,value] of params){
    if(["select","order","limit"].includes(key)) continue;
    if(key==="or" || key==="and"){
      if(!value.startsWith("(")||!value.endsWith(")")) throw Error("Invalid observer OR filter");
      if(key==="and" && value.startsWith("(or(") && value.endsWith("))")) value=value.slice(3,-1);
      conditions.push("("+value.slice(1,-1).split(",").map(item=>{
        const dot=item.indexOf(".");
        return filter(item.slice(0,dot),item.slice(dot+1));
      }).join(" or ")+")");
    }else conditions.push(filter(key,value));
  }
  const where=conditions.length?" where "+conditions.join(" and "):"";
  const relation="public."+identifier(table);
  if(method==="PATCH"){
    if(!params.has("id") || !params.has("status")) throw Error("Unbounded observer update");
    const entries=Object.entries(JSON.parse(options.body ?? "{}"));
    if(!entries.length || entries.some(([key])=>!["reply_due_at","reply_working_at","status","failure_code"].includes(key)))
      throw Error("Unsupported observer update column");
    const assignments=entries.map(([key,value])=>identifier(key)+"="+bind(value));
    const result=await connection.query("update "+relation+" set "+assignments.join(",")+where+" returning *",args);
    return new Headers(options.headers).get("Prefer")==="return=representation"?result.rows:undefined;
  }
  const select=params.get("select") ?? "*";
  const columns=table==="erika_conversation_revisions" && select==="version" ? "version::double precision as version" : select==="*"?"*":select.split(",").map(identifier).join(",");
  const order=params.get("order");
  const ordering=order?" order by "+order.split(",").map(item=>{
    const [key,direction]=item.split(".");
    if(direction!=="asc"&&direction!=="desc") throw Error("Unsupported observer ordering");
    return identifier(key)+" "+direction;
  }).join(","):"";
  const limit=params.get("limit");
  if(limit!==null && !/^\d{1,4}$/.test(limit)) throw Error("Invalid observer limit");
  return (await connection.query("select "+columns+" from "+relation+where+ordering+(limit===null?"":" limit "+bind(limit)),args)).rows;
}
