import {requireOwner} from "@/lib/owner-auth";
import {miaPortraitCandidates,miaPortraitName} from "@/lib/appearance-gallery";
import {miaPortraitSelectionEnabled,selectedMiaPortrait,selectMiaPortrait} from "@/lib/mia-contact-portrait";
import {readPrivatePhoto} from "@/lib/private-photo-store";

const headers={"Cache-Control":"private, no-store"};

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (!miaPortraitSelectionEnabled()) return new Response(null,{status:404,headers});
  try {
    return Response.json({candidates:miaPortraitCandidates,selected:await selectedMiaPortrait() ?? null},{headers});
  } catch {
    return Response.json({error:"Could not load the portrait selection."},{status:503,headers});
  }
}

export async function POST(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (!miaPortraitSelectionEnabled()) return new Response(null,{status:404,headers});
  const body=await request.json().catch(()=>null);
  const filename=miaPortraitName(body?.filename);
  if (!filename) return Response.json({error:"Choose portrait A or B."},{status:400,headers});
  try {
    await readPrivatePhoto(filename);
    await selectMiaPortrait(filename);
    return Response.json({selected:filename},{headers});
  } catch {
    return Response.json({error:"Could not save the portrait selection. Try again."},{status:503,headers});
  }
}
