import {requireOwner} from "@/lib/owner-auth";
import {appendWorld,ownerWorld,worldHistory,WorldValidationError} from "@/lib/shared-world-store";
import {calendarConflicts,validWorldEntry} from "@/lib/shared-world";

const headers={"Cache-Control":"private, no-store"};

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  const id=new URL(request.url).searchParams.get("id");
  if (id && !/^[0-9a-f-]{36}$/.test(id)) return Response.json({error:"Invalid record ID."},{status:400,headers});
  try {
    return Response.json({entries:id ? await worldHistory(id) : await ownerWorld()},{headers});
  } catch {
    return Response.json({error:"World records unavailable."},{status:503,headers});
  }
}

export async function PUT(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  const input=await request.json().catch(()=>null);
  if(!validWorldEntry(input)) return Response.json({error:"Check the title, dates and knowledge audience."},{status:400,headers});
  try {
    const previous = input.revision>0 ? (await worldHistory(input.id))[0] : undefined;
    const rescheduled = previous?.kind==="event" && input.participants.length>0 &&
      ([["starts_at",input.starts_at],["ends_at",input.ends_at]] as const).some(([key,value])=>
        (value ? Date.parse(value) : null)!==(previous[key] ? Date.parse(previous[key]!) : null));
    const entry={...input,title:input.title.trim(),detail:input.detail.trim(),source:"Owner dashboard",
      ...(rescheduled && ["confirmed","proposed"].includes(input.state) ? {state:"proposed" as const,rsvps:{}} : {})};
    const conflicts=calendarConflicts(await ownerWorld(),entry).map(row=>({id:row.id,title:row.title,starts_at:row.starts_at}));
    const [saved]=await appendWorld(entry);
    if(!saved) return Response.json({error:"The record changed or conflicts with a current activity. Reload before saving."},{status:409,headers});
    return Response.json({entry:saved,conflicts},{headers});
  } catch (error) {
    if (error instanceof WorldValidationError) return Response.json({error:error.message},{status:400,headers});
    return Response.json({error:"Could not save world record."},{status:503,headers});
  }
}
