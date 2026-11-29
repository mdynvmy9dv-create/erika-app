import { createHash, timingSafeEqual } from "node:crypto";
import { advanceLife } from "@/lib/life-engine";
export const maxDuration = 240;
export async function GET(req:Request){
  const secret=process.env.CRON_SECRET;
  const digest=(s:string)=>createHash("sha256").update(s).digest();
  if(!secret || !timingSafeEqual(digest(req.headers.get("authorization")||""),digest("Bearer "+secret))) return new Response(null,{status:401});
  if(process.env.ERIKA_LIFE_ENABLED!=="true") return Response.json({status:"disabled"});
  try{return Response.json(await advanceLife());}catch{return Response.json({error:"Life worker failed"},{status:503});}
}
