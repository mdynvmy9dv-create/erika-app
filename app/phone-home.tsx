"use client";

import {useEffect,useRef,useState,type CSSProperties} from "react";
import Link from "next/link";
import {ResumeMessages} from "./message-resume";
import {useHoldAction} from "./use-hold-action";
import styles from "./phone-home.module.css";

const applications = [
  {name:"Messages",href:"/threads"},
  {name:"Photos",href:"/photos"},
  {name:"Camera",href:"/camera"},
  {name:"Rooms",href:"/rooms"},
  {name:"Calendar",href:"/calendar"},
  {name:"Contacts",href:"/contacts"},
  {name:"Settings",href:"/settings"},
  {name:"Phone",href:"/calls"},
];
const favorites=["Phone","Messages","Photos","Settings"];
const defaultOrder=applications.map(app=>app.name);
const preferenceKey="erika-home-v1";
type HomePreferences={order:string[];dock:string[];palette:"coast"|"dusk";wallpaper?:string};
const defaults:HomePreferences={order:defaultOrder,dock:favorites,palette:"coast"};

function readPreferences():HomePreferences {
  try {
    const saved=JSON.parse(localStorage.getItem(preferenceKey) ?? "null");
    if (!saved || typeof saved!=="object") return defaults;
    const names=applications.map(app=>app.name);
    const unique=(value:unknown,allowed:string[])=>Array.isArray(value) ?
      [...new Set(value.filter((name):name is string=>typeof name==="string" && allowed.includes(name)))] : [];
    const order=unique(saved.order,defaultOrder);
    const dock=unique(saved.dock,names).slice(0,4);
    const wallpaper=typeof saved.wallpaper==="string" && saved.wallpaper.length<=700000 &&
      /^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(saved.wallpaper) ? saved.wallpaper : undefined;
    return {order:[...order,...defaultOrder.filter(name=>!order.includes(name))],
      dock:[...dock,...favorites.filter(name=>!dock.includes(name))].slice(0,4),palette:saved.palette==="dusk" ? "dusk" : "coast",wallpaper};
  } catch {return defaults;}
}


export default function PhoneHome({preview=false,customize=false}:{preview?:boolean;customize?:boolean}) {
  const [prefs,setPrefs]=useState(defaults);
  const [error,setError]=useState("");
  const hold=useHoldAction();
  const openEditor=()=>{if (!dialog.current?.open) dialog.current?.showModal();};
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const refresh=()=>setPrefs(readPreferences());
    refresh();
    const onStorage=(event:StorageEvent)=>{if (event.key===preferenceKey) refresh();};
    window.addEventListener("storage",onStorage);
    return ()=>window.removeEventListener("storage",onStorage);
  },[]);
  useEffect(()=>{if (customize && !dialog.current?.open) dialog.current?.showModal();},[customize]);
  function save(next:HomePreferences) {
    try {localStorage.setItem(preferenceKey,JSON.stringify(next));setPrefs(next);setError("");}
    catch {setError("This device couldn’t save the Home Screen preference.");}
  }
  function move(index:number,distance:number) {
    const grid=prefs.order.filter(name=>!prefs.dock.includes(name));
    [grid[index],grid[index+distance]]=[grid[index+distance],grid[index]];
    const order=[...grid,...prefs.order.filter(name=>prefs.dock.includes(name))];
    save({...prefs,order});
  }
  async function upload(file:File|undefined) {
    if (!file) return;
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>12000000) {
      return setError("Choose a JPEG, PNG or WebP image under 12 MB.");
    }
    const source=URL.createObjectURL(file);
    try {
      const bitmap=new Image();
      bitmap.src=source;
      await bitmap.decode();
      const scale=Math.min(1,1080/bitmap.naturalWidth,1920/bitmap.naturalHeight);
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(bitmap.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(bitmap.naturalHeight*scale));
      const context=canvas.getContext("2d");
      if (!context) throw Error();
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const wallpaper=canvas.toDataURL("image/webp",.72);
      if (wallpaper.length>700000 || !wallpaper.startsWith("data:image/webp;base64,")) throw Error();
      save({...prefs,wallpaper});
    } catch {setError("This image couldn’t be used as a wallpaper.");}
    finally {URL.revokeObjectURL(source);}
  }
  function tile(app:typeof applications[number]) {
    const contents=<><span className={styles.icon} data-app={app.name} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={"/phone-icons/"+app.name.toLowerCase()+".webp"} alt="" width={42} height={42}/>
    </span>
      <span className={styles.label}>{app.name}</span></>;
    if (app.name==="Messages") return <ResumeMessages key={app.name} className={styles.tile}>{contents}</ResumeMessages>;
    return app.href
      ? <Link key={app.name} href={app.href} prefetch={false} className={styles.tile}>{contents}</Link>
      : <span key={app.name} className={styles.tile} aria-disabled="true" title="In development">{contents}</span>;
  }
  return <main className={styles.home} data-palette={prefs.palette}
    style={prefs.wallpaper ? {"--wallpaper":`url("${prefs.wallpaper}")`} as CSSProperties : undefined}>
    <div className={styles.page}>
      <header className={styles.masthead}>
        <span className={styles.brandMark} aria-hidden="true">E</span>
        <div><h1>Erika</h1>{preview && <p className={styles.preview}>Home Screen preview</p>}</div>
      </header>
      <nav aria-label="Applications" className={styles.grid} {...hold(openEditor)}>{prefs.order.filter(name=>!prefs.dock.includes(name)).map(name=>tile(applications.find(app=>app.name===name)!))}</nav>
      <nav aria-label="Favorites" className={styles.dock} {...hold(openEditor)}>{prefs.dock.map(name=>tile(applications.find(app=>app.name===name)!))}</nav>
      <dialog ref={dialog} className={styles.editor} aria-labelledby="home-editor-title">
        <form method="dialog" className={styles.editorHeader}><h2 id="home-editor-title">Customize Home</h2><button>Done</button></form>
        <div className={styles.editorBody} data-sheet-scroll>
          <fieldset><legend>Wallpaper</legend>
            <button type="button" aria-pressed={!prefs.wallpaper && prefs.palette==="coast"} onClick={()=>save({...prefs,wallpaper:undefined,palette:"coast"})}>Oregon coast</button>
            <button type="button" aria-pressed={!prefs.wallpaper && prefs.palette==="dusk"} onClick={()=>save({...prefs,wallpaper:undefined,palette:"dusk"})}>Oregon dusk</button>
            <label className={styles.file}>Choose a photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>void upload(event.target.files?.[0])}/></label>
            <p>Your wallpaper stays on this device.</p>
          </fieldset>
          <fieldset><legend>Favorites dock</legend>
            {prefs.dock.map((name,i)=><label key={i}>Position {i+1}
              <select value={name} onChange={event=>{const dock=[...prefs.dock];dock[i]=event.target.value;save({...prefs,dock});}}>
                {applications.map(app=><option key={app.name} disabled={app.name!==name && prefs.dock.includes(app.name)}>{app.name}</option>)}
              </select>
            </label>)}
          </fieldset>
          <fieldset><legend>Application order</legend>
            {prefs.order.filter(name=>!prefs.dock.includes(name)).map((name,i)=><div key={name} className={styles.orderRow}><span>{name}</span>
              <button type="button" aria-label={"Move "+name+" earlier"} disabled={i===0} onClick={()=>move(i,-1)}>↑</button>
              <button type="button" aria-label={"Move "+name+" later"} disabled={i===prefs.order.length-prefs.dock.length-1} onClick={()=>move(i,1)}>↓</button>
            </div>)}
          </fieldset>
          {error && <p role="alert">{error}</p>}
        </div>
        <footer className={styles.editorFooter}><button type="button" onClick={()=>save(defaults)}>Restore defaults</button></footer>
      </dialog>
    </div>
  </main>;
}
