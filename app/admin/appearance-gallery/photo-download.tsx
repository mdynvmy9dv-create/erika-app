"use client";

import {useState} from "react";
import {PhotoViewer} from "../../thread-ui";

export function AppearancePhotoDownload({src}:{src:string}) {
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="glass-primary mt-3 w-full"
      onClick={()=>setOpen(true)}>Download</button>
    {open && <PhotoViewer src={src} close={()=>setOpen(false)}/>}
  </>;
}
