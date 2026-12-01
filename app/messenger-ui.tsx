import Link from "next/link";
import type {ReactNode} from "react";

const iconPaths = {
  home:"m4 11 8-7 8 7v9h-6v-6h-4v6H4Z",
  back:"m15 18-6-6 6-6", next:"m9 18 6-6-6-6",
  search:"m20 20-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  chat:"M20 11.5a7.5 7.5 0 0 1-7.5 7.5H4l1.5-3.5A7.5 7.5 0 1 1 20 11.5Z",
  call:"M5 4h4l2 5-3 2a13 13 0 0 0 5 5l2-3 5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1Z",
  photos:"M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M16 9h.01",
  compose:"M12 5H5v14h14v-7m-8 1 2-.4 7-7-1.6-1.6-7 7-.4 2Z",
  profile:"M12 12a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM5 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2",
  more:"M5 12h.01m7 0h.01m7 0h.01",
  calendar:"M4 6h16v14H4zM4 10h16M8 4v4m8-4v4M8 14h2m4 0h2",
  heart:"M12 20 4.9 13a4.4 4.4 0 1 1 6.2-6.2l.9.9.9-.9a4.4 4.4 0 0 1 6.2 6.2Z",
  wardrobe:"M4 5h16v15H4zM12 5v15m-3-9v3m6-3v3",
  location:"M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Zm-7 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  settings:"M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-7 2v4",
  bell:"M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20h4",
  appearance:"M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10Z",
  budget:"M4 6h16v12H4zM4 10h16m-12 4h3",
  archive:"M5 8h14v12H5zM4 4h16v4H4zm5 8h6",
  pulse:"M3 12h5l2-6 4 12 2-6h5",
  plus:"M12 5v14M5 12h14",
  close:"m6 6 12 12M18 6 6 18",
  share:"M12 14V4m-4 4 4-4 4 4M5 12v8h14v-8",
} as const;

export type IconName = keyof typeof iconPaths;
export function MessengerIcon({name}:{name:IconName}) {
  return <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]}/></svg>;
}

const tabs = [
  {label:"Home",href:"/",icon:"home"},
  {label:"Chats",href:"/threads",icon:"chat"},
  {label:"Calls",href:"/calls",icon:"call"},
  {label:"Photos",href:"/photos",icon:"photos"},
] as const;

export function MessengerTabs({active}:{active:typeof tabs[number]["label"]}) {
  return <nav className="messenger-tabs" aria-label="Main navigation">{tabs.map(tab=>
    <Link key={tab.label} href={tab.href} aria-current={active===tab.label ? "page" : undefined}>
      <MessengerIcon name={tab.icon}/><span>{tab.label}</span>
    </Link>
  )}</nav>;
}

export function ScreenHeader({title,back,action,large=false}:{title:string;back?:{href:string;label:string};action?:ReactNode;large?:boolean}) {
  const controls=<>{back && <Link className="icon-control" href={back.href} aria-label={back.label}><MessengerIcon name="back"/></Link>}{action}</>;
  if (large) return <header className="screen-header screen-header-large">
    {(back || action) && <div className="screen-header-controls">{controls}</div>}
    <h1>{title}</h1>
  </header>;
  return <header className="screen-header">
    {back && <Link className="icon-control" href={back.href} aria-label={back.label}><MessengerIcon name="back"/></Link>}
    <h1>{title}</h1>{action}
  </header>;
}
