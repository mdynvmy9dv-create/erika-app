"use client";
import {readChatSnapshot,writeChatSnapshot} from "../session-chat-cache";
import {MessengerTabs,ScreenHeader} from "../messenger-ui";
import {PhotoViewer} from "../thread-ui";
import { useEffect, useRef, useState } from "react";

type Photo = { id: number | string; image: string; created_at: string; character?:string; origin?:string };
const albums=["All","Erika","Bella","Mia","Camera"] as const;
type Album=typeof albums[number];

export default function Photos() {
  const [selected,setSelected] = useState("");
  const [photos, setPhotos] = useState<Photo[]|undefined>(()=>readChatSnapshot<Photo[]>("gallery"));
  const [failed, setFailed] = useState(false);
  const [album,setAlbum]=useState<Album>(()=>readChatSnapshot<Album>("gallery-album") ?? "All");
  const viewport=useRef<HTMLDivElement>(null);
  const ready=photos!==undefined;
  useEffect(()=>{
    if (ready && viewport.current) viewport.current.scrollTop=readChatSnapshot<number>("gallery-scroll:"+album) ?? 0;
  },[album,ready]);
  const visible=photos?.filter(photo=>album==="All" || (album==="Camera" ? photo.origin==="camera" : (photo.character ?? "Erika")===album));
  const dateLabel=new Intl.DateTimeFormat(undefined,{dateStyle:"full"});
  const groups=new Map<string,Photo[]>();
  for (const photo of visible ?? []) {
    const date=new Date(photo.created_at);
    const label=Number.isNaN(date.getTime()) ? "Undated" : dateLabel.format(date);
    const group=groups.get(label);
    if (group) group.push(photo);
    else groups.set(label,[photo]);
  }
  const index=visible?.findIndex(photo=>photo.image===selected) ?? -1;
  const previous=index>0 ? visible?.[index-1] : undefined;
  const next=index>=0 ? visible?.[index+1] : undefined;
  useEffect(() => {
    const controller = new AbortController();
    const options={cache:"no-store",signal:controller.signal} as const;
    Promise.all([fetch("/api/messages?type=image",options),fetch("/api/threads/photo",options).catch(()=>undefined)])
      .then(async ([direct, social])=>{
        if (!direct.ok) throw Error();
        const {messages} = await direct.json();
        const others = social?.ok ? (await social.json()).photos : [];
        const delivered:Photo[] = others.map((row:{id:string;thread:string;image_path:string;delivered_at:string;origin?:string})=>({
          id:row.id,image:row.image_path,created_at:row.delivered_at,origin:row.origin,character:row.thread==="bella" ? "Bella" : row.thread==="mia" ? "Mia" : "Erika",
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
    <ScreenHeader large title="Photos"/>
    <nav aria-label="Photo albums" className="ios-segments">
      {albums.map(name=><button type="button" key={name} aria-pressed={name===album}
        onClick={()=>{writeChatSnapshot("gallery-album",name);setAlbum(name);}}>{name}</button>)}
    </nav>
    <div className="chat-scroll photo-library" ref={viewport}
      onScroll={event=>writeChatSnapshot("gallery-scroll:"+album,event.currentTarget.scrollTop)}>
      {failed && <p role="status">Couldn’t load photos. Reload to try again.</p>}
      {!failed && !photos && <p role="status">Loading photos…</p>}
      {visible?.length === 0 && <p>No photos in this album yet.</p>}
      {[...groups].map(([date,items])=><section key={date} aria-label={date}>
        <h2>{date}</h2>
        <ul className="photo-date-grid">
          {items.map(({id,image,character})=><li key={image+id}>
            <button type="button" onClick={()=>setSelected(image)} aria-label={"Photo from "+(character ?? "Erika")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image+"?thumb=1"} decoding="async" alt="" loading="lazy"/>
            </button>
          </li>)}
        </ul>
      </section>)}
    </div>
    {selected && <PhotoViewer src={selected} close={()=>setSelected("")}
      previous={previous ? ()=>setSelected(previous.image) : undefined}
      next={next ? ()=>setSelected(next.image) : undefined}/>}
    <MessengerTabs active="Photos"/>
  </main>;
}
