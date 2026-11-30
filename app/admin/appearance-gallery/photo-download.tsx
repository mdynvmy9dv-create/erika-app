"use client";

import {useState} from "react";
import {PhotoViewer} from "../../thread-ui";

export function AppearancePhotoDownload({src}:{src:string}) {
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="mt-3 block w-full rounded-xl bg-blue-600 px-4 py-2 text-white"
      onClick={()=>setOpen(true)}>Download</button>
    {open && <PhotoViewer src={src} close={()=>setOpen(false)}/>}
  </>;
}
