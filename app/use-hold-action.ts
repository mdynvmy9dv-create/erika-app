"use client";

import {useEffect,useRef} from "react";
import type {MouseEvent,PointerEvent} from "react";

export function useHoldAction() {
  const origin=useRef<{x:number;y:number;id:number} | null>(null);
  const timer=useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const preventClick=useRef(0);

  function cancel() {
    clearTimeout(timer.current);
    origin.current=null;
  }

  useEffect(()=>()=>clearTimeout(timer.current),[]);

  return (open:()=>void)=>({
    onPointerDown(event:PointerEvent<HTMLElement>) {
      if (!event.isPrimary || event.button!==0) return;
      cancel();
      origin.current={x:event.clientX,y:event.clientY,id:event.pointerId};
      timer.current=setTimeout(()=>{
        preventClick.current=Date.now()+800;
        open();
      },500);
    },
    onPointerMove(event:PointerEvent<HTMLElement>) {
      const start=origin.current;
      if (start?.id===event.pointerId && Math.hypot(event.clientX-start.x,event.clientY-start.y)>10) cancel();
    },
    onPointerUp:cancel,
    onPointerCancel:cancel,
    onPointerLeave:cancel,
    onContextMenu(event:MouseEvent<HTMLElement>) {
      event.preventDefault();
      cancel();
      preventClick.current=Date.now()+800;
      open();
    },
    onClickCapture(event:MouseEvent<HTMLElement>) {
      if (event.detail && Date.now()<preventClick.current) {
        preventClick.current=0;
        event.preventDefault();
        event.stopPropagation();
      }
    },
  });
}
