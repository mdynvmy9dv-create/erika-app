"use client";

import {useLayoutEffect,useRef,useState} from "react";

export function useConversationScroll(key:string,ready:boolean) {
  const list=useRef<HTMLElement>(null);
  const content=useRef<HTMLDivElement>(null);
  const initialized=useRef(false);
  const follows=useRef(true);
  const prepend=useRef<{height:number;top:number}|null>(null);
  const [atLatest,setAtLatest]=useState(true);

  function scrollToLatest() {
    follows.current=true;
    if (list.current) list.current.scrollTop=list.current.scrollHeight;
    setAtLatest(true);
  }

  function onScroll() {
    const element=list.current;
    if (!element || !initialized.current) return;
    follows.current=element.scrollHeight-element.clientHeight-element.scrollTop<96;
    setAtLatest(follows.current);
  }

  function preservePrepend() {
    const element=list.current;
    if (element) prepend.current={height:element.scrollHeight,top:element.scrollTop};
  }

  useLayoutEffect(()=>{
    const element=list.current;
    const timeline=content.current;
    if (!ready || !element || !timeline) return;
    initialized.current=true;
    follows.current=true;
    element.scrollTop=element.scrollHeight;
    const observer=new ResizeObserver(()=>{
      if (follows.current) element.scrollTop=element.scrollHeight;
    });
    observer.observe(element);
    observer.observe(timeline);
    return ()=>{initialized.current=false;observer.disconnect();};
  },[key,ready]);

  useLayoutEffect(()=>{
    const element=list.current;
    if (!initialized.current || !element) return;
    if (prepend.current) {
      element.scrollTop=prepend.current.top+element.scrollHeight-prepend.current.height;
      prepend.current=null;
    } else if (follows.current) element.scrollTop=element.scrollHeight;
  });

  return {list,content,onScroll,scrollToLatest,preservePrepend,atLatest};
}
