"use client";

import Link from "next/link";
import {useEffect,useState} from "react";

type Scene={location:string;outfit:string;activity:string};
type Memory={source_key:string;fingerprint:string;recollection:string;superseded_at:string|null};
const sections=["Activity","Wardrobe","Memories"] as const;
type Section=typeof sections[number];

export function ProfileSections({person,scene}:{person:string;scene:Scene|null}){
  const [section,setSection]=useState<Section>("Activity");
  const [memories,setMemories]=useState<Memory[]>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if (section!=="Memories" || memories!==undefined) return;
    const controller=new AbortController();
    fetch("/api/admin/memory?person="+encodeURIComponent(person),{signal:controller.signal,cache:"no-store"})
      .then(async response=>{if (!response.ok) throw Error();return response.json();})
      .then(data=>setMemories(data.memories.filter((memory:Memory)=>!memory.superseded_at)))
      .catch(()=>{if (!controller.signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[section,person,memories]);
  return <>
    <nav className="ios-segments profile-segments" aria-label="Profile sections">
      {sections.map(item=><button key={item} type="button" aria-pressed={section===item} onClick={()=>setSection(item)}>{item}</button>)}
    </nav>
    <section className="ios-group profile-panel" aria-label={section}>
      {section==="Activity" && <>
        <h2>Current activity</h2><p>{scene?.activity || "No activity recorded."}</p>
        {scene?.location && <p className="text-[var(--hint)]">{scene.location}</p>}
      </>}
      {section==="Wardrobe" && <>
        <h2>Current outfit</h2><p>{scene?.outfit || "No current outfit recorded."}</p>
        {person==="erika" && <Link href="/admin/wardrobe">Manage wardrobe</Link>}
      </>}
      {section==="Memories" && <>
        <h2>Memories</h2>
        {failed ? <p role="status">Memories couldn’t load.</p> : !memories ? <p role="status">Loading memories…</p> :
          memories.length ? <ul>{memories.map(memory=><li key={memory.source_key+memory.fingerprint}>{memory.recollection}</li>)}</ul> :
          <p>No memories recorded.</p>}
        <Link href="/admin/memories">Review memory records</Link>
      </>}
    </section>
  </>;
}
