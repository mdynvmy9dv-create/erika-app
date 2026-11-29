"use client";
import {readChatSnapshot,writeChatSnapshot} from "../session-chat-cache";
import {MessengerTabs,ScreenHeader} from "../messenger-ui";
import {PhotoViewer} from "../thread-ui";
import { useEffect, useState } from "react";

type Photo = { id: number | string; image: string; created_at: string; character?:string };

export default function Photos() {
  const [selected,setSelected] = useState("");
  const [photos, setPhotos] = useState<Photo[]|undefined>(()=>readChatSnapshot<Photo[]>("gallery"));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const options={cache:"no-store",signal:controller.signal} as const;
    Promise.all([fetch("/api/messages?type=image",options),fetch("/api/threads/photo",options).catch(()=>undefined)])
      .then(async ([direct, social])=>{
        if (!direct.ok) throw Error();
        const {messages} = await direct.json();
        const others = social?.ok ? (await social.json()).photos : [];
        const delivered:Photo[] = others.map((row:{id:string;thread:string;image_path:string;delivered_at:string})=>({
          id:row.id,image:row.image_path,created_at:row.delivered_at,character:row.thread==="bella" ? "Bella" : row.thread==="mia" ? "Mia" : "Erika",
        }));
        const combined:Photo[]=[...messages,...delivered].filter((message:Photo)=>
          typeof message.image==="string" && /^\/api\/photos\/[a-zA-Z0-9_.%-]+$/.test(message.image)
        ).sort((a,b)=>b.created_at.localeCompare(a.created_at));
        setPhotos(combined);
        writeChatSnapshot("gallery",combined);
      })
      .catch(()=>{if (!controller.signal.aborted) setFailed(true);});
    return () => controller.abort();
  }, []);

  return <main className="chat-shell">
    <ScreenHeader title="Photos"/>
    <div className="chat-scroll">
      {failed && <p role="status">Couldn’t load photos. Reload to try again.</p>}
      {!failed && !photos && <p role="status">Loading photos…</p>}
      {photos?.length === 0 && <p>Photos saved in your chat will appear here.</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos?.map(({ id, image, created_at, character }) => <li key={id} className="min-w-0">
          <button type="button" onClick={()=>setSelected(image)} className="block w-full overflow-hidden rounded-xl bg-[var(--panel)]">
            {/* Private photos use the same owner session as chat. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image+"?thumb=1"} decoding="async" alt={"Photo from "+(character ?? "Erika")} loading="lazy" className="aspect-[4/5] w-full object-cover" />
          </button>
          <time dateTime={created_at} className="mt-1 block text-xs text-neutral-400">
            {new Date(created_at).toLocaleDateString()}
          </time>
        </li>)}
      </ul>
    </div>
    {selected && <PhotoViewer src={selected} close={()=>setSelected("")}/>}
    <MessengerTabs active="Photos"/>
  </main>;
}
