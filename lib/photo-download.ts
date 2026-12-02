export const maxPhotoBytes = 8 * 1024 * 1024;

export function imageFormat(bytes: Uint8Array) {
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((byte,i) => bytes[i] === byte)) {
    return { contentType:"image/png",extension:"png" };
  }
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return {contentType:"image/jpeg",extension:"jpg"};
  }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8,12)) === "WEBP") {
    return {contentType:"image/webp",extension:"webp"};
  }
  throw Error("The generated photo did not contain supported image bytes");
}

export async function downloadPhoto(source: string, provider: "replicate" | "fal" = "replicate") {
  const url = new URL(source);
  const domain = provider === "fal" ? "fal.media" : "replicate.delivery";
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !(url.hostname === domain || url.hostname.endsWith("." + domain))) {
    throw Error("The photo provider returned an unexpected download URL");
  }
  // Some delivery objects use a generic binary content type.
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  const type = response.headers.get("content-type")?.split(";")[0]?.toLowerCase();
  if (!response.ok || !response.body) throw Error("Photo download returned HTTP " + response.status);
  if (type && !["application/octet-stream","binary/octet-stream","image/jpeg","image/jpg","image/png","image/webp"].includes(type)) {
    await response.body.cancel();
    throw Error("The photo provider returned an unsupported image format");
  }
  if (Number(response.headers.get("content-length")) > maxPhotoBytes) {
    await response.body.cancel();
    throw Error("The generated photo is too large");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxPhotoBytes) {
      await reader.cancel();
      throw Error("The generated photo is too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset);offset+=chunk.byteLength; }
  return { bytes, ...imageFormat(bytes) };
}
