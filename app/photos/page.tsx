"use client";
import {MessengerTabs,ScreenHeader} from "../messenger-ui";
import {PhotoViewer} from "../thread-ui";
import { useEffect, useState } from "react";

type Photo = { id: number | string; image: string; created_at: string };

export default function Photos() {
  const [selected,setSelected] = useState("");
  const [photos, setPhotos] = useState<Photo[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/messages", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const { messages } = await response.json();
        setPhotos(messages.filter((message: Photo) =>
          typeof message.image === "string" && /^\/api\/photos\/[a-zA-Z0-9_.%-]+$/.test(message.image)
        ).reverse());
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  return <main className="chat-shell">
    <ScreenHeader title="Photos"/>
    <div className="chat-scroll">
      {failed && <p role="status">Couldn’t load photos. Reload to try again.</p>}
      {!failed && !photos && <p role="status">Loading photos…</p>}
      {photos?.length === 0 && <p>Photos saved in your chat will appear here.</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos?.map(({ id, image, created_at }) => <li key={id} className="min-w-0">
          <button type="button" onClick={()=>setSelected(image)} className="block w-full overflow-hidden rounded-xl bg-[var(--panel)]">
            {/* Private photos use the same owner session as chat. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="Photo from Erika" loading="lazy" className="aspect-[4/5] w-full object-cover" />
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
