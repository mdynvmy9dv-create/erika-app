"use client";

import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {albums,groupPhotosByDate,photoKey,photosForAlbum,privatePhotoLibrary,type Album,type LibraryPhoto} from "@/lib/photo-library";
import {readChatSnapshot,writeChatSnapshot} from "../session-chat-cache";
import {MessengerTabs,ScreenHeader} from "../messenger-ui";
import {PhotoViewer} from "../thread-ui";

const dateLabel=new Intl.DateTimeFormat(undefined,{dateStyle:"long"});

export default function Photos() {
  const [selection,setSelection]=useState<{photos:LibraryPhoto[];index:number}>();
  const [photos,setPhotos]=useState<LibraryPhoto[]|undefined>(()=>readChatSnapshot<LibraryPhoto[]>("gallery"));
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [album,setAlbum]=useState<Album>(()=>readChatSnapshot<Album>("gallery-album") ?? "All");
  const viewport=useRef<HTMLDivElement>(null);
  const restoreFocus=useRef<{scroll:number;target:HTMLButtonElement}>(undefined);
  const ready=photos!==undefined;
  const viewing=!!selection;

  useLayoutEffect(()=>{
    if (!ready || viewing || !viewport.current) return;
    const restore=restoreFocus.current;
    if (restore) restoreFocus.current=undefined;
    const position=restore?.scroll ?? readChatSnapshot<number>("gallery-scroll:"+album) ?? 0;
    restore?.target.focus({preventScroll:true});
    viewport.current.scrollTop=position;
  },[album,ready,viewing]);

  const visible=photosForAlbum(photos ?? [],album);
  const groups=groupPhotosByDate(visible,dateLabel);

  useEffect(()=>{
    const controller=new AbortController();
    const options={cache:"no-store",credentials:"same-origin",signal:controller.signal} as const;
    Promise.all([fetch("/api/messages?type=image",options),fetch("/api/threads/photo",options).catch(()=>undefined)])
      .then(async ([direct,social])=>{
        if (!direct.ok) throw Error();
        const {messages}=await direct.json();
        const others=social?.ok ? (await social.json()).photos : [];
        const combined=privatePhotoLibrary(messages,others);
        if (controller.signal.aborted) return;
        setPhotos(combined);
        setFailed(false);
        writeChatSnapshot("gallery",combined);
      })
      .catch(()=>{if (!controller.signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[attempt]);

  function openPhoto(photo:LibraryPhoto,target:HTMLButtonElement){
    const index=visible.indexOf(photo);
    if (index<0) return;
    restoreFocus.current={scroll:viewport.current?.scrollTop ?? 0,target};
    setSelection({photos:visible,index});
  }

  function browse(direction:number){
    setSelection(old=>old && {...old,index:old.index+direction});
  }

  return <main className="chat-shell user-surface dark-glass photos-screen">
    <ScreenHeader large title="Photos"/>
    <nav aria-label="Photo albums" className="library-albums">
      {albums.map(name=><button type="button" key={name} aria-pressed={name===album}
        onClick={()=>{writeChatSnapshot("gallery-album",name);setAlbum(name);}}>{name}</button>)}
    </nav>
    <div className="chat-scroll photo-library" ref={viewport}
      onScroll={event=>{if (!viewing) writeChatSnapshot("gallery-scroll:"+album,event.currentTarget.scrollTop);}}>
      {failed && <p className="glass-status" role="status">Couldn’t load photos. <button type="button" onClick={()=>{
        setFailed(false);setAttempt(count=>count+1);
      }}>Retry</button></p>}
      {!failed && !ready && <p className="glass-status" role="status">Loading photos…</p>}
      {ready && !visible.length && <p className="glass-status">No photos in this album yet.</p>}
      {[...groups].map(([date,items])=><section key={date} aria-label={date}>
        <h2>{date}</h2>
        <ul className="photo-date-grid">
          {items.map(photo=><li key={photoKey(photo)}>
            <button type="button" onClick={event=>openPhoto(photo,event.currentTarget)} aria-label={"Photo from "+(photo.character ?? "Erika")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.image+"?thumb=1"} decoding="async" alt="" loading="lazy"/>
            </button>
          </li>)}
        </ul>
      </section>)}
    </div>
    {selection && <PhotoViewer src={selection.photos[selection.index].image} close={()=>setSelection(undefined)}
      position={{index:selection.index+1,total:selection.photos.length}}
      previous={selection.index>0 ? ()=>browse(-1) : undefined}
      next={selection.index+1<selection.photos.length ? ()=>browse(1) : undefined}/>}
    <MessengerTabs active="Photos"/>
  </main>;
}
