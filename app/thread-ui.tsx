"use client";

import {useState} from "react";
import {appearanceReviewPhotos} from "@/lib/appearance-gallery";

const portraits:Record<string,string> = {
  Bella:appearanceReviewPhotos[0].name,
  Erika:appearanceReviewPhotos[1].name,
};

export function ContactAvatar({name}:{name:string}) {
  const [failed,setFailed] = useState(false);
  return <span className="contact-avatar">
    {portraits[name] && !failed ? <img alt="" src={"/api/photos/"+portraits[name]} onError={()=>setFailed(true)} /> : name[0]}
  </span>;
}

export function TypingDots({name}:{name:string}) {
  return <div className="chat-bubble chat-incoming typing-dots" role="status" aria-label={name+" is replying"}>
    <i/><i/><i/>
  </div>;
}
