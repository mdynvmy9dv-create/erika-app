"use client";

import {useEffect,useState} from "react";
import {appearanceReviewPhotos} from "@/lib/appearance-gallery";

const portraits:Record<string,string> = {
  Bella:appearanceReviewPhotos[0].name,
  Erika:appearanceReviewPhotos[1].name,
  Mia:"contact-mia-approved.jpg",
};

const avatarRequests=new Map<string,Promise<string>>();

export function invalidateMiaAvatar() {
  const existing=avatarRequests.get(portraits.Mia);
  avatarRequests.delete(portraits.Mia);
  void existing?.then(url=>{if (url) URL.revokeObjectURL(url);});
}

export function ContactAvatar({name}:{name:string}) {
  const [src,setSrc]=useState("");
  useEffect(()=>{
    const file=portraits[name];
    if (!file) return;
    let visible=true;
    let loading=avatarRequests.get(file);
    if (!loading) {
      loading=fetch("/api/photos/"+file+"?thumb=1",{cache:"no-store"}).then(async response=>{
        if (!response.ok) throw Error();
        return URL.createObjectURL(await response.blob());
      }).catch(()=>{
        avatarRequests.delete(file);
        return "";
      });
      avatarRequests.set(file,loading);
    }
    void loading.then(url=>{if (visible) setSrc(url);});
    return ()=>{visible=false;};
  },[name]);
  return <span className="contact-avatar">
    <span aria-hidden="true">{name[0]}</span>
    {src && <img alt="" src={src} decoding="async" onError={()=>setSrc("")}/>}
  </span>;
}

export function TypingDots({name}:{name:string}) {
  return <div className="chat-bubble chat-incoming typing-dots" role="status" aria-label={name+" is replying"}>
    <i/><i/><i/>
  </div>;
}

export function GroupAvatar() {
  return <span className="group-avatar" aria-hidden="true">
    <ContactAvatar name="Erika"/><ContactAvatar name="Bella"/><ContactAvatar name="Mia"/>
  </span>;
}

export function PhotoViewer({src,close}:{src:string;close:()=>void}) {
  const [failed,setFailed]=useState(false);
  return <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-50 grid grid-rows-[1fr_auto] place-items-center bg-black p-4 text-white"
    onKeyDown={event=>{if(event.key==="Escape") close();}}>
    {failed ? <div role="status" className="text-center">
      <p>This photo could not load. If your session expired, sign in and reopen it.</p>
      <button type="button" className="px-4 py-3 underline" onClick={()=>setFailed(false)}>Retry photo</button>
    </div> : <img src={src} alt="Full-size photo" className="min-h-0 max-h-full max-w-full object-contain" onError={()=>setFailed(true)}/>}
    <div className="flex w-full justify-center gap-5 pb-[env(safe-area-inset-bottom)]">
      {!failed && src.startsWith("/api/photos/") && <a href={src.split("?",1)[0]+"?download=1"} className="rounded-full px-4 py-3 text-sm">Download</a>}
      <button autoFocus onClick={close} className="rounded-full bg-neutral-800 px-4 py-3 text-sm">Done</button>
    </div>
  </div>;
}
