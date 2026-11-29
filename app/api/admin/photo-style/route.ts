import {requireOwner} from "@/lib/owner-auth";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import {activePhotoStyle,isPhotoStyle} from "@/lib/photo-style-store";
import {photoStyles} from "@/lib/phone-photography";

const headers={"Cache-Control":"private, no-store"};
function staged() {
  return process.env.VERCEL_ENV==="preview" &&
    process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
}

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (!staged()) return new Response(null,{status:404,headers});
  try {
    const [active,history]=await Promise.all([activePhotoStyle(),
      companionDb("erika_photo_style_history?select=style,changed_at&order=id.desc&limit=15")]);
    return Response.json({active,history,styles:photoStyles},{headers});
  } catch {
    return Response.json({error:"Photo style history is unavailable."},{status:503,headers});
  }
}

export async function POST(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (!staged()) return new Response(null,{status:404,headers});
  const {style}=await request.json().catch(()=>({})) ?? {};
  if (!isPhotoStyle(style)) return Response.json({error:"Choose a saved photo style."},{status:400,headers});
  try {
    await companionRpc("erika_approve_photo_style",{preset:style});
    return Response.json({active:style},{headers});
  } catch {
    return Response.json({error:"Could not save the photo style."},{status:503,headers});
  }
}
