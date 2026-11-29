import process from "node:process";
import {isAppearanceReview} from "./appearance-gallery.ts";
import {photoBucket,validPhotoName} from "./photo-access.ts";
import {imageFormat,maxPhotoBytes} from "./photo-download.ts";
import {supabaseAuthHeaders,supabaseServerKey} from "./supabase-server.ts";

export class PrivatePhotoError extends Error {
  readonly status:number;
  constructor(status:number) {
    super("Private photo unavailable");
    this.status=status;
  }
}

export async function readPrivatePhoto(name:string) {
  if (!validPhotoName(name)) throw new PrivatePhotoError(404);
  const project = process.env.SUPABASE_URL?.replace(/\/$/,"");
  const key = supabaseServerKey();
  if (!project || !key) throw new PrivatePhotoError(503);
  // Review images were saved to the original private review bucket.
  const bucket = isAppearanceReview(name) ? "erika-photos" : photoBucket;
  const response = await fetch(project+"/storage/v1/object/authenticated/"+encodeURIComponent(bucket)+"/"+encodeURIComponent(name),{
    headers:supabaseAuthHeaders(key),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw new PrivatePhotoError(response.status===404 || response.status===400 ? 404 : 502);
  }
  if (Number(response.headers.get("content-length"))>maxPhotoBytes || !response.body) {
    await response.body?.cancel();
    throw new PrivatePhotoError(413);
  }
  const reader = response.body.getReader();
  const chunks:Uint8Array[] = [];
  let size=0;
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>maxPhotoBytes) {
      await reader.cancel();
      throw new PrivatePhotoError(413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset=0;
  for (const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try {
    return {bytes,...imageFormat(bytes)};
  } catch {
    throw new PrivatePhotoError(415);
  }
}
