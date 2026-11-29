"use client";
import {useEffect,useState} from "react";

export default function PushSettings() {
  const [enabled,setEnabled]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  useEffect(()=>{
    if("serviceWorker" in navigator) navigator.serviceWorker.getRegistration().then(async registration=>{
      setEnabled(Boolean(await registration?.pushManager?.getSubscription()));
    }).catch(()=>{});
  },[]);
  return <section className="mt-8">
    <h2 className="text-2xl font-semibold">Device notifications</h2>
    <p className="my-2 text-sm text-neutral-300">On iPhone, add Erika to your Home Screen and open it there to enable notifications.</p>
    <button disabled={busy} className="rounded bg-white px-4 py-2 text-black" onClick={async()=>{
      setBusy(true);
      setStatus("");
      try {
        if(!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) throw Error("This browser can’t enable notifications here.");
        if(!enabled && await Notification.requestPermission()!=="granted") throw Error("Notification permission wasn’t granted.");
        const registration=await navigator.serviceWorker.register("/erika-worker.js");
        await navigator.serviceWorker.ready;
        const current=await registration.pushManager.getSubscription();
        if(enabled && current) {
          const r=await fetch("/api/push",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({endpoint:current.endpoint})});
          if(!r.ok) throw Error("Couldn’t disable this device.");
          await current.unsubscribe();
          setEnabled(false);
        } else {
          const r=await fetch("/api/push",{cache:"no-store"});
          if(!r.ok) throw Error("Notification setup is unavailable.");
          const {publicKey}=await r.json();
          const base64=publicKey.replace(/-/g,"+").replace(/_/g,"/");
          const key=Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length/4)*4,"=")), ch=>ch.charCodeAt(0));
          const subscription=current ?? await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
          const saved=await fetch("/api/push",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(subscription)});
          if(!saved.ok) {
            if(!current) await subscription.unsubscribe();
            throw Error("Couldn’t register this device.");
          }
          setEnabled(true);
        }
      } catch(error) {setStatus(error instanceof Error ? error.message : "Couldn’t update notifications.");}
      finally {setBusy(false);}
    }}>{enabled?"Disable on this device":"Enable on this device"}</button>
    <p role="status">{status}</p>
  </section>;
}
