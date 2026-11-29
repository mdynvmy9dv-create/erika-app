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
    const image = await readPrivatePhoto(name);
    const attachment = new URL(request.url).searchParams.get("download")==="1";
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
