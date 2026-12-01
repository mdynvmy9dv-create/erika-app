import Link from "next/link";
import WorldCalendar from "../admin/world-calendar";
import {ScreenHeader} from "../messenger-ui";

export default function Calendar() {
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Calendar" back={{href:"/",label:"Back to Home Screen"}}/>
    <div className="chat-scroll"><WorldCalendar calendar/>
      <Link href="/weather" className="settings-row mt-3 text-[var(--accent)]">Portland Weather</Link>
    </div>
  </main>;
}
