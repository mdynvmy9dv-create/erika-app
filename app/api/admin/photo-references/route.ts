import {requireOwner} from "@/lib/owner-auth";
import {companionDb} from "@/lib/companion-storage";
import {imageFormat} from "@/lib/photo-download";
import {supabaseAuthHeaders,supabaseServerKey} from "@/lib/supabase-server";
import {photoBucket} from "@/lib/photo-access";

const privateHeaders={"Cache-Control":"private, no-store"};
const maxBytes=3_000_000;

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  try {
    const references=await companionDb("erika_photo_references?select=*&order=created_at.desc&limit=30");
    return Response.json({references},{headers:privateHeaders});
  } catch {
    return Response.json({error:"Reference list unavailable."},{status:503,headers:privateHeaders});
  }
}

export async function POST(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV!=="preview") return new Response(null,{status:404,headers:privateHeaders});
  if (Number(request.headers.get("content-length"))>maxBytes+10_000) {
    return Response.json({error:"Reference exceeds 3 MB."},{status:413,headers:privateHeaders});
  }
  const data=await request.formData().catch(()=>null);
  const file=data?.get("image");
  const label=data?.get("label");
  if (!(file instanceof File) || !file.size || file.size>maxBytes || typeof label!=="string" || !label.trim() || label.trim().length>120) {
    return Response.json({error:"Choose an image up to 3 MB and enter a name."},{status:400,headers:privateHeaders});
  }
  const bytes=new Uint8Array(await file.arrayBuffer());
  let format;
  try {format=imageFormat(bytes);} catch {
    return Response.json({error:"Choose a JPEG, PNG, or WebP."},{status:415,headers:privateHeaders});
  }
  const key=supabaseServerKey();
  const url=process.env.SUPABASE_URL?.replace(/\/$/,"");
  if (!key || !url) return Response.json({error:"Private storage is unavailable."},{status:503,headers:privateHeaders});
  const filename="studio-reference-"+crypto.randomUUID()+"."+format.extension;
  const object=url+"/storage/v1/object/"+encodeURIComponent(photoBucket)+"/"+filename;
  let uploaded=false;
  try {
    const response=await fetch(object,{method:"POST",headers:{...supabaseAuthHeaders(key),"Content-Type":format.contentType,"x-upsert":"false"},body:bytes,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw Error("Upload rejected");
    uploaded=true;
    await companionDb("erika_photo_references",{method:"POST",body:JSON.stringify({filename,label:label.trim()})});
    return Response.json({filename,label:label.trim()},{status:201,headers:privateHeaders});
  } catch {
    // A metadata response can fail after committing. Keep the private object so
    // a committed library entry cannot point at a missing file.
    if (uploaded) console.warn("Private reference metadata could not be confirmed.");
    return Response.json({error:"Could not confirm the reference. Refresh the list before retrying."},{status:503,headers:privateHeaders});
  }
}
