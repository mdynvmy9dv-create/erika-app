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

    const proactiveOnly = new URL(request.url).searchParams.get("source") === "life";
    const [inbox] = await inboxRows("erika").catch(()=>[]);
    const response = await fetch(
      `${supabaseUrl}/rest/v1/messages?select=id,created_at,role,type,text,image,source,conversation_id,metadata&conversation_id=eq.main&order=created_at.desc,id.desc&limit=${proactiveOnly ? "12&source=eq.life" : new URL(request.url).searchParams.get("preview")==="1" ? "1" : "250"}`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Supabase load error:", errorText);

      return Response.json(
        { error: "Could not load messages" },
        { status: 500 }
      );
    }

    const rows = await response.json();
    const messages = rows.reverse().map((row: { image?: string | null }) => ({
      ...row, image: historyPhoto(row.image, supabaseUrl),
    }));

    return Response.json({
      messages,inbox,
    });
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
