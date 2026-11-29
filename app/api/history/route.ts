import { requireOwner } from "@/lib/owner-auth";
import { companionDb } from "@/lib/companion-storage";
import { historyPhoto } from "@/lib/photo-access";

type SavedMessage = {
  id: string | number;
  created_at: string;
  role: "user" | "assistant";
  type: "text" | "image";
  text: string | null;
  image: string | null;
  source: string | null;
};

export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const query = new URL(request.url).searchParams;
  const before = query.get("before");
  const id = query.get("id");
  if ((before !== null || id !== null) && (!before || !id ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(before) ||
      !Number.isFinite(Date.parse(before)) ||
      !/^(?:\d{1,20}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(id))) {
    return Response.json({ error:"Invalid history cursor." },{status:400});
  }
  try {
    const params = new URLSearchParams({
      select:"id,created_at,role,type,text,image,source",
      conversation_id:"eq.main", order:"created_at.desc,id.desc", limit:"51",
    });
    if (before && id) params.set("or", `(created_at.lt.${before},and(created_at.eq.${before},id.lt.${id}))`);
    const rows = await companionDb<SavedMessage[]>("messages?" + params);
    const page = rows.slice(0,50);
    const last = page.at(-1);
    return Response.json({
      messages: page.map(row => ({...row,image:historyPhoto(row.image,process.env.SUPABASE_URL)})),
      next: rows.length>50 && last ? { before:last.created_at,id:String(last.id) } : null,
    }, { headers:{"Cache-Control":"private, no-store"} });
  } catch {
    return Response.json({error:"Couldn’t load the archive."},{status:503});
  }
}
