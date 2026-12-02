// Byte layout and ETag of the verified, immutable Replicate training archive.
export const weightSize = 343805464;
const memberOffset = 3072;
const archiveSize = 343818240;
const archiveETag = '"11c3e4f05b42e27800d46a9669fc8477"';
const locatorDigest = "840f31b02f08cbb434e2b23a364959f637c893997610a16b05ae51086ebe3397";
export const stagingOrigin = "https://mvkpgxqpcwsrdiqywohk.supabase.co";

export function weightUrl(locator: string) {
  return stagingOrigin + "/functions/v1/erika-life/weights/" + locator + "/erika-v2.safetensors";
}

export function weightRange(value: string | null) {
  if (value === null) return [0, weightSize - 1];
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, weightSize - Number(match[2]));
  const last = match[1] && match[2] ? Number(match[2]) : weightSize - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(last) || start >= weightSize || last < start) return;
  return [start, Math.min(last, weightSize - 1)];
}

export async function serveWeights(request: Request, origin: string | undefined, transport = fetch) {
  const path = new URL(request.url).pathname;
  const locator = /\/erika-life\/weights\/([a-zA-Z0-9]{16,96})\/erika-v2\.safetensors$/.exec(path)?.[1];
  if (!locator || origin !== stagingOrigin) return new Response(null,{status:404});
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(locator));
  const hex = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,"0")).join("");
  if (hex !== locatorDigest) return new Response(null,{status:404});
  const raw = request.headers.get("Range");
  const range = weightRange(raw);
  if (!range) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+weightSize}});
  const [start,last] = range;
  const length = last-start+1;
  const headers = new Headers({"Content-Type":"application/octet-stream","Content-Length":String(length),
    "Accept-Ranges":"bytes","Cache-Control":"private, no-store","Content-Disposition":'attachment; filename="erika-v2.safetensors"'});
  if (raw) headers.set("Content-Range",`bytes ${start}-${last}/${weightSize}`);
  const status = raw ? 206 : 200;
  if (request.method === "HEAD") return new Response(null,{status,headers});
  const first = memberOffset+start, end = memberOffset+last;
  try {
    const upstream = await transport("https://replicate.delivery/xezq/"+locator+"/trained_model.tar",{
      headers:{Range:`bytes=${first}-${end}`,"If-Match":archiveETag,"Accept-Encoding":"identity"},
      redirect:"error",signal:request.signal
    });
    if (upstream.status !== 206 || !upstream.body || upstream.headers.get("etag") !== archiveETag ||
        upstream.headers.get("content-range") !== `bytes ${first}-${end}/${archiveSize}` ||
        Number(upstream.headers.get("content-length")) !== length) {
      await upstream.body?.cancel();
      return new Response(null,{status:502});
    }
    return new Response(upstream.body,{status,headers});
  } catch { return new Response(null,{status:502}); }
}
