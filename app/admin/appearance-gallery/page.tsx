import {headers} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {ScreenHeader} from "../../messenger-ui";
import {appearanceGalleryPath,appearanceReviewPhotos} from "@/lib/appearance-gallery";
import {requireOwner} from "@/lib/owner-auth";
import {AppearancePhotoDownload} from "./photo-download";
import {readPrivatePhoto} from "@/lib/private-photo-store";

export const dynamic = "force-dynamic";

export default async function AppearanceGallery() {
  if (process.env.VERCEL_ENV !== "preview") notFound();
  const denied = requireOwner(new Request("https://gallery.invalid",{headers:await headers()}));
  if (denied?.status===401) redirect("/sign-in?next="+encodeURIComponent(appearanceGalleryPath));
  if (denied) throw Error("Owner access is unavailable.");
  const photos = await Promise.allSettled(appearanceReviewPhotos.map(photo=>readPrivatePhoto(photo.name)));
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Appearance review" back={{href:"/admin",label:"Back to owner dashboard"}}/>
    <div className="chat-scroll">
      <ul className="grid gap-3 sm:grid-cols-2">
        {appearanceReviewPhotos.map((photo,index)=>{
          const image = photos[index];
          return <li key={photo.name} className="ios-group min-w-0">
            <h2 className="mb-2 text-lg font-medium">{photo.title}</h2>
            {image.status==="fulfilled" ? <>
              {/* Inline the authorized bytes to avoid a second authentication request for each preview. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="mx-auto max-h-[70dvh] w-full rounded-lg object-contain"
                alt={photo.title} src={`data:${image.value.contentType};base64,${Buffer.from(image.value.bytes).toString("base64")}`}/>
              <AppearancePhotoDownload src={`/api/photos/${photo.name}`}/>
            </> : <p role="status">This private image could not be loaded. Reload the gallery to retry.</p>}
          </li>;
        })}
      </ul>
    </div>
  </main>;
}
