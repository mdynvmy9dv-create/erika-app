import {recentRequestedPhotos} from "@/lib/requested-photos";
import {inboxRows} from "@/lib/inbox";
import { supabaseAuthHeaders, supabaseServerKey } from "@/lib/supabase-server";
import { historyPhoto } from "../../../lib/photo-access";
import { requireOwner } from "../../../lib/owner-auth";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = supabaseServerKey();

function supabaseHeaders() {
  return {
    ...supabaseAuthHeaders(supabaseKey!),
    "Content-Type": "application/json",
  };
}

// Load saved conversation history
export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;

  try {
    if (!supabaseUrl || !supabaseKey) {
      return Response.json(
        { error: "Supabase environment variables are missing" },
        { status: 500 }
      );
    }

    const params=new URL(request.url).searchParams;
    const proactiveOnly=params.get("source")==="life";
    const recent=params.get("page")==="recent";
    const photosOnly=params.get("type")==="image";
    const before=params.get("before");
    let boundary="";
    if (before) {
      const [at,id,extra]=before.split("|");
      if (!recent || extra!==undefined || !/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(at) ||
          !Number.isFinite(Date.parse(at)) || !/^\d{1,19}$/.test(id ?? "")) {
        return Response.json({error:"Invalid conversation cursor."},{status:400});
      }
      boundary="&or="+encodeURIComponent("(created_at.lt."+at+",and(created_at.eq."+at+",id.lt."+id+"))");
    }
    const [inbox]=before || photosOnly ? [] : await inboxRows("erika").catch(()=>[]);
    const withRequests=!before && (recent || proactiveOnly);
    const limit=proactiveOnly ? "12&source=eq.life" : params.get("preview")==="1" ? "1" : recent ? "41" : "250";
    const [response,photos] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/messages?select=id,created_at,role,type,text,image,source,conversation_id,metadata&conversation_id=eq.main&order=created_at.desc,id.desc&limit=${limit}${boundary}${photosOnly ? "&type=eq.image&image=not.is.null" : ""}`,
        {headers:supabaseHeaders(),cache:"no-store"},
      ),
      withRequests ? recentRequestedPhotos("erika").catch(()=>undefined) : undefined,
    ]);

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Supabase load error:", errorText);

      return Response.json(
        { error: "Could not load messages" },
        { status: 500 }
      );
    }

    const rows = await response.json();
    const oldest=recent && rows.length>40 ? rows[39] : undefined;
    const page=recent ? rows.slice(0,40) : rows;
    const messages = page.reverse().map((row: { image?: string | null }) => ({
      ...row, image: historyPhoto(row.image, supabaseUrl),
    }));

    return Response.json({
      messages,inbox,photos,nextBefore:oldest ? oldest.created_at+"|"+oldest.id : undefined,
    },{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    console.error("Message load error:", error);

    return Response.json(
      { error: "Something went wrong loading messages" },
      { status: 500 }
    );
  }
}

// Save one message
export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;

  try {
    if (!supabaseUrl || !supabaseKey) {
      return Response.json(
        { error: "Supabase environment variables are missing" },
        { status: 500 }
      );
    }

    const {
      role,
      type,
      text,
      image,
      source,
      conversation_id,
      metadata,
    } = await req.json();

    if (!role || !type) {
      return Response.json(
        { error: "role and type are required" },
        { status: 400 }
      );
    }

    const record = {
      role,
      type,

      text: text ?? null,
      image: image ?? null,

      source: source ?? "text",

      conversation_id:
        conversation_id ?? "main",

      metadata:
        metadata ?? {},
    };

    const response = await fetch(
      `${supabaseUrl}/rest/v1/messages`,
      {
        method: "POST",
        headers: {
          ...supabaseHeaders(),
          Prefer: "return=representation",
        },
        body: JSON.stringify(record),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Supabase save error:", errorText);

      return Response.json(
        { error: "Could not save message" },
        { status: 500 }
      );
    }

    const saved = await response.json();

    return Response.json({
      message: saved[0],
    });
  } catch (error) {
    console.error("Message save error:", error);

    return Response.json(
      { error: "Something went wrong saving message" },
      { status: 500 }
    );
  }
}
