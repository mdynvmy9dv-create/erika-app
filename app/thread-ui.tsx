"use client";

import {MessengerIcon} from "./messenger-ui";

import {useEffect,useRef,useState,type TouchEvent} from "react";
import {saveViewerPhoto} from "@/lib/save-viewer-photo";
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
  return <span className="contact-avatar" data-contact={name}>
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

export function PhotoViewer({src,close,previous,next,position}:{src:string;close:()=>void;previous?:()=>void;next?:()=>void;position?:{index:number;total:number}}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const dismiss=useRef(close);
  const marker=useRef<string>(null);
  const [attempt,setAttempt]=useState(0);
  const [photo,setPhoto]=useState<{file:File;url:string}>();
  const [error,setError]=useState("");
  const saving=useRef(false);
  const [savePending,setSavePending]=useState(false);
  const [zoom,setZoom]=useState({scale:1,x:0,y:0});
  const gesture=useRef<{x:number;y:number;distance:number;zoom:typeof zoom}|null>(null);

  useEffect(()=>{dismiss.current=close;},[close]);
  useEffect(()=>{
    const modal=dialog.current;
    if (!modal) return;
    marker.current ??= crypto.randomUUID();
    if (history.state?.erikaPhoto!==marker.current) history.pushState({...history.state,erikaPhoto:marker.current},"");
    const back=()=>{if (history.state?.erikaPhoto!==marker.current) dismiss.current();};
    window.addEventListener("popstate",back);
    modal.showModal();
    return ()=>{window.removeEventListener("popstate",back);modal.close();};
  },[]);

  useEffect(()=>{
    const controller=new AbortController();
    let objectUrl="";
    async function load() {
      setError("");
      setPhoto(undefined);
      try {
        const url=new URL(src,location.href);
        if (url.origin===location.origin && url.pathname.startsWith("/api/photos/")) {
          url.searchParams.delete("thumb");
          url.searchParams.delete("download");
        }
        const response=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"same-origin",redirect:"error"});
        if (!response.ok) throw Error();
        const blob=await response.blob();
        if (controller.signal.aborted) return;
        if (!blob.type.startsWith("image/")) throw Error();
        const file=new File([blob],url.pathname.split("/").at(-1) || "photo",{type:blob.type});
        objectUrl=URL.createObjectURL(file);
        setPhoto({file,url:objectUrl});
      } catch {
        if (!controller.signal.aborted) setError("The photo couldn’t load. Try again.");
      }
    }
    void load();
    return ()=>{controller.abort();if (objectUrl) URL.revokeObjectURL(objectUrl);};
  },[src,attempt]);

  function closeViewer() {
    if (history.state?.erikaPhoto===marker.current) history.back();
    else close();
  }

  function touchStart(event:TouchEvent) {
    const [first,second]=Array.from(event.touches);
    if (!first) return;
    gesture.current={x:first.clientX,y:first.clientY,
      distance:second ? Math.hypot(second.clientX-first.clientX,second.clientY-first.clientY) : 0,zoom};
  }

  function touchMove(event:TouchEvent) {
    const start=gesture.current;
    const [first,second]=Array.from(event.touches);
    if (!start || !first) return;
    if (second && start.distance) {
      const scale=Math.min(5,Math.max(1,start.zoom.scale*Math.hypot(second.clientX-first.clientX,second.clientY-first.clientY)/start.distance));
      setZoom({scale,x:scale===1 ? 0 : start.zoom.x,y:scale===1 ? 0 : start.zoom.y});
    } else if (start.zoom.scale>1 && !start.distance) {
      const limitX=event.currentTarget.clientWidth*(start.zoom.scale-1)/2;
      const limitY=event.currentTarget.clientHeight*(start.zoom.scale-1)/2;
      setZoom({scale:start.zoom.scale,x:Math.min(limitX,Math.max(-limitX,start.zoom.x+first.clientX-start.x)),
        y:Math.min(limitY,Math.max(-limitY,start.zoom.y+first.clientY-start.y))});
    }
  }

  function touchEnd(event:TouchEvent) {
    const start=gesture.current;
    const end=event.changedTouches[0];
    gesture.current=null;
    if (!start || !end || start.distance || start.zoom.scale!==1) return;
    const x=end.clientX-start.x;
    const y=end.clientY-start.y;
    if (y>90 && Math.abs(x)<70) closeViewer();
    else if (Math.abs(x)>65 && Math.abs(x)>Math.abs(y)*1.35) browse(x<0 ? next : previous);
  }

  function browse(action:(()=>void)|undefined) {
    if (!action || saving.current) return;
    setZoom({scale:1,x:0,y:0});
    action();
  }

  async function savePhoto() {
    if (!photo || saving.current) return;
    saving.current=true;
    setSavePending(true);
    setError("");
    try {
      const appleTouch=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
      const standalone=matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & {standalone?:boolean}).standalone===true;
      const result=await saveViewerPhoto(photo,navigator,{
        nativeOnly:appleTouch || standalone,
        download:(url,name)=>{
          const link=document.createElement("a");
          link.href=url;
          link.download=name;
          link.hidden=true;
          dialog.current?.append(link);
          try {link.click();}
          finally {link.remove();}
        },
      });
      if (result==="unavailable") setError("Couldn’t open the save menu. Try Download again.");
    } finally {
      saving.current=false;
      setSavePending(false);
    }
  }

  return <dialog ref={dialog} className="photo-viewer" aria-label="Photo"
      onCancel={event=>{event.preventDefault();closeViewer();}}
      onKeyDown={event=>{
        if (event.key==="ArrowLeft" && previous) {event.preventDefault();browse(previous);}
        if (event.key==="ArrowRight" && next) {event.preventDefault();browse(next);}
      }}>
    <div className="photo-viewer-header">
      {position && <p className="photo-viewer-position" aria-live="polite">{position.index} / {position.total}</p>}
      <button type="button" autoFocus onClick={closeViewer} aria-label="Close photo"><MessengerIcon name="close"/></button>
    </div>
    <div className="photo-viewer-stage" onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd}
      onTouchCancel={()=>{gesture.current=null;}} onDoubleClick={()=>setZoom(current=>({scale:current.scale===1 ? 2 : 1,x:0,y:0}))}>
      {photo && <img src={photo.url} alt="Full-size photo" draggable={false}
        style={{transform:`translate(${zoom.x}px,${zoom.y}px) scale(${zoom.scale})`}}/>}
      {!photo && !error && <p role="status">Loading photo…</p>}
      {error && <div role="status"><p>{error}</p>{!photo && <button type="button" onClick={()=>setAttempt(value=>value+1)}>Retry</button>}</div>}
    </div>
    <div className="photo-viewer-actions">
      {previous && <button type="button" aria-label="Previous photo" onClick={()=>browse(previous)}><MessengerIcon name="back"/></button>}
      {next && <button type="button" aria-label="Next photo" onClick={()=>browse(next)}><MessengerIcon name="next"/></button>}
      {photo && <button type="button" className="viewer-download" onClick={()=>void savePhoto()} disabled={savePending}>
        <MessengerIcon name="share"/><span>{savePending ? "Opening save menu…" : "Download"}</span>
      </button>}
    </div>
  </dialog>;
}
