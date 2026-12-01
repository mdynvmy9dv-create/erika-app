import {requireOwner} from "@/lib/owner-auth";
import {activeRoom,closeRoom,openRoom} from "@/lib/shared-world-store";
import {isPhotoThread} from "@/lib/requested-photos";
import {listVisualEnvironments} from "@/lib/visual-environments";

const headers={"Cache-Control":"private, no-store"};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const environmentId=/^[a-z0-9-]{1,80}$/;
function guard(request:Request){
  return requireOwner(request) ?? (process.env.VERCEL_ENV!=="preview" ||
    process.env.SUPABASE_URL?.replace(/\/$/,"")!=="https://mvkpgxqpcwsrdiqywohk.supabase.co" ?
    new Response(null,{status:404,headers}) : undefined);
}
function fail(error:string,status:number){return Response.json({error},{status,headers});}

export async function GET(request:Request){
  const denied=guard(request);
  if (denied) return denied;
  try {
    const [environments,room]=await Promise.all([listVisualEnvironments(),activeRoom()]);
    return Response.json({places:environments.map(({id,name,description})=>({id,name,description})),room},{headers});
  } catch {return fail("Rooms couldn’t load.",503);}
}

export async function POST(request:Request){
  const denied=guard(request);
  if (denied) return denied;
  const data=await request.json().catch(()=>null);
  const {id,place,participants}=data ?? {};
  const activity=typeof data?.activity==="string" ? data.activity.trim() : "";
  if (typeof id!=="string" || !uuid.test(id) || typeof place!=="string" || !environmentId.test(place) ||
      !Array.isArray(participants) || participants.length<1 || participants.length>3 ||
      !participants.every(isPhotoThread) || new Set(participants).size!==participants.length || !activity || activity.length>180)
    return fail("Choose a place, participants, and an activity.",400);
  try {
    const [room]=await openRoom(id,place,participants,activity);
    if (room) return Response.json({room},{status:201,headers});
    const existing=await activeRoom();
    return existing?.id===id ? Response.json({room:existing},{headers}) : fail("A participant is unavailable, a room is already open, or this session ended.",409);
  } catch (error) {
    return error instanceof Error && error.message.endsWith("HTTP 409") ? fail("A room is already open.",409) : fail("The room couldn’t open.",503);
  }
}

export async function PATCH(request:Request){
  const denied=guard(request);
  if (denied) return denied;
  const {id}=await request.json().catch(()=>({})) ?? {};
  if (typeof id!=="string" || !uuid.test(id)) return fail("Choose a valid room.",400);
  try {
    await closeRoom(id);
    return Response.json({room:null},{headers});
  } catch {return fail("The room couldn’t close.",503);}
}
