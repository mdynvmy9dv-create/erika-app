import Link from "next/link";
import {MessengerIcon,ScreenHeader} from "../messenger-ui";
import {sections} from "./sections";

export default function OwnerDashboard() {
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Owner dashboard" back={{href:"/settings",label:"Back to settings"}}/>
    <div className="chat-scroll space-y-4">
      {[sections.slice(0,6),sections.slice(6,10),sections.slice(10)].map(group=>
        <nav className="settings-group" key={group[0].id} aria-label={group[0].label+" and related settings"}>
          {group.map(section=><Link className="settings-row" key={section.id} href={"/admin/"+section.id}>
            <MessengerIcon name={section.icon}/><span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{section.label}</span>
              <span className="block text-xs text-[var(--hint)]">{section.detail}</span>
            </span><MessengerIcon name="next"/>
          </Link>)}
        </nav>)}
    </div>
  </main>;
}
