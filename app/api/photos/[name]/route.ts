import sharp from "sharp";
import {selectedMiaPortrait} from "@/lib/mia-contact-portrait";
import {requireOwner} from "@/lib/owner-auth";
import {PrivatePhotoError,readPrivatePhoto} from "@/lib/private-photo-store";

const privateHeaders = {
  "Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff",
};

export async function GET(request:Request, context:{params:Promise<{name:string}>}) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const {name} = await context.params;
  try {
    const source = name==="contact-mia-approved.jpg" ? await selectedMiaPortrait() ?? name : name;
    const image = await readPrivatePhoto(source);
    const query=new URL(request.url).searchParams;
    const attachment=query.get("download")==="1";
    if (!attachment && query.get("thumb")==="1") {
      try {
        const thumbnail=await sharp(image.bytes,{limitInputPixels:20_000_000}).rotate()
          .resize({width:420,height:560,fit:"inside",withoutEnlargement:true}).webp({quality:78}).toBuffer();
        return new Response(new Uint8Array(thumbnail),{headers:{...privateHeaders,"Content-Type":"image/webp",
          "Content-Length":String(thumbnail.byteLength)}});
      } catch { /* An unsupported thumbnail can still be opened from its original. */ }
    }
    return new Response(image.bytes, {headers:{
      ...privateHeaders,
      "Content-Type":image.contentType,
      "Content-Length":String(image.bytes.byteLength),
      ...(attachment ? {"Content-Disposition":`attachment; filename="${name}"`} : {}),
    }});
  } catch(error) {
    return new Response(null,{status:error instanceof PrivatePhotoError ? error.status : 502,headers:privateHeaders});
  }
}
