import {companionDb} from "../../../lib/companion-storage.ts";
import {assessmentFilter} from "../../../lib/photo-assessment.ts";
import {readPrivatePhoto} from "../../../lib/private-photo-store.ts";

export async function readAssessmentOriginal(id:unknown) {
  const headers={"Cache-Control":"private, no-store"};
  if (typeof id!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
    return new Response(null,{status:400,headers});
  }
  const [job]=await companionDb<{image_path:string}[]>(
    "erika_requested_photos?id=eq."+id+"&comparison_label=in."+assessmentFilter+"&status=eq.done&select=image_path");
  const name=job?.image_path.match(/^\/api\/photos\/([a-z0-9_.-]+)$/)?.[1];
  if (!name) return new Response(null,{status:404,headers});
  const {bytes,contentType}=await readPrivatePhoto(name);
  if (bytes.length>512*1024) return new Response(null,{status:413,headers});
  const chunks=[];
  for (let i=0;i<bytes.length;i+=8192) chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
  return Response.json({contentType,base64:btoa(chunks.join(""))},{headers});
}
