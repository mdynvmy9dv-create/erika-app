"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,type ReactNode} from "react";
import {readChatSnapshot,writeChatSnapshot} from "./session-chat-cache";

const lastConversation="last-conversation";

export function RememberConversation({thread}:{thread:string}) {
  useEffect(()=>writeChatSnapshot(lastConversation,thread),[thread]);
  return null;
}

export function ResumeMessages({children,className}:{children:ReactNode;className:string}) {
  const router=useRouter();
  return <Link href="/threads" prefetch={false} className={className} onClick={event=>{
    const thread=readChatSnapshot<string>(lastConversation);
    if (!thread || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.push("/threads?chat="+encodeURIComponent(thread));
  }}>{children}</Link>;
}
