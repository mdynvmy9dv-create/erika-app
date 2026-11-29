import { supabaseAuthHeaders, supabaseServerKey } from "@/lib/supabase-server";
import { requireOwner } from "../../../../lib/owner-auth";
import { photoBucket, validPhotoName } from "../../../../lib/photo-access";

export async function GET(request: Request, context: { params: Promise<{ name: string }> }) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const { name } = await context.params;
  if (!validPhotoName(name)) return new Response(null, { status: 404 });

  const project = process.env.SUPABASE_URL;
  const key = supabaseServerKey();
  if (!project || !key) return new Response(null, { status: 503 });
  try {
    const response = await fetch(
      `${project}/storage/v1/object/authenticated/${encodeURIComponent(photoBucket)}/${encodeURIComponent(name)}`,
      { headers: { ...supabaseAuthHeaders(key) }, redirect: "error", cache: "no-store" }
    );
    if (!response.ok) return new Response(null, { status: response.status >= 500 ? 502 : 404 });
    const type = response.headers.get("content-type")?.split(";")[0];
    if (!type || !/^image\/(jpeg|png|webp)$/i.test(type)) return new Response(null, { status: 415 });
    return new Response(response.body, { headers: {
      "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"
    } });
  } catch {
    return new Response(null, { status: 502 });
  }
}
