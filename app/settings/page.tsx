import Link from "next/link";
import {ContactAvatar} from "../thread-ui";
import {MessengerIcon,ScreenHeader} from "../messenger-ui";

export default function SettingsPage() {
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Settings" back={{href:"/",label:"Back to Home Screen"}}/>
    <div className="chat-scroll space-y-4">
      <div className="ios-group flex items-center gap-3"><ContactAvatar name="Alex"/><strong>Alex</strong></div>
      <div className="settings-group">
        <Link className="settings-row" href="/home-preview?customize=1"><MessengerIcon name="home"/><span className="flex-1">Customize Home</span><MessengerIcon name="next"/></Link>
        <Link className="settings-row" href="/weather"><MessengerIcon name="location"/><span className="flex-1">Weather</span><MessengerIcon name="next"/></Link>
      </div>
      <div className="settings-group">
        <Link className="settings-row" href="/history"><MessengerIcon name="archive"/><span className="flex-1">Conversation archive</span><MessengerIcon name="next"/></Link>
      </div>
      <div className="settings-group">
        <Link className="settings-row" href="/admin/locations"><MessengerIcon name="location"/><span className="flex-1">Manage locations</span><MessengerIcon name="next"/></Link>
        <Link className="settings-row" href="/admin/notifications"><MessengerIcon name="bell"/><span className="flex-1">Notifications</span><MessengerIcon name="next"/></Link>
        <Link className="settings-row" href="/admin/appearance"><MessengerIcon name="appearance"/><span className="flex-1">Appearance</span><MessengerIcon name="next"/></Link>
        <Link className="settings-row" href="/admin"><MessengerIcon name="settings"/><span className="flex-1">Owner dashboard</span><MessengerIcon name="next"/></Link>
        {process.env.VERCEL_ENV==="preview" && <form action="/auth/logout" method="post">
          <button type="submit" className="settings-row w-full">Sign out</button>
        </form>}
      </div>
    </div>
  </main>;
}
