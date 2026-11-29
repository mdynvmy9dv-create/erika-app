export const maxPhotoBytes = 8 * 1024 * 1024;
const formats = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

export async function downloadPhoto(source: string) {
  const url = new URL(source);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !(url.hostname === "replicate.delivery" || url.hostname.endsWith(".replicate.delivery"))) {
    throw Error("The photo provider returned an unexpected download URL");
  }
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  const contentType = response.headers.get("content-type")?.split(";")[0];
  if (!response.ok || !response.body || !contentType || !Object.hasOwn(formats, contentType)) {
    throw Error("The photo provider returned an unsupported image");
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
  if (!total) throw Error("The generated photo was empty");
  return { bytes: Buffer.concat(chunks, total), contentType, extension: formats[contentType as keyof typeof formats] };
}
