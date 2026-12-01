export type LibraryPhoto = {id:number|string;image:string;created_at:string;character?:string;origin?:string};
type DeliveredPhoto = {id:string;thread:string;image_path:string;delivered_at:string;origin?:string};

export const albums=["All","Erika","Bella","Mia","Camera"] as const;
export type Album=typeof albums[number];

export function privatePhotoLibrary(direct:LibraryPhoto[],social:DeliveredPhoto[]) {
  const photos:LibraryPhoto[]=[...direct,...social.map(row=>({
    id:row.id,image:row.image_path,created_at:row.delivered_at,origin:row.origin,
    character:row.thread==="bella" ? "Bella" : row.thread==="mia" ? "Mia" : "Erika",
  }))];
  const seen=new Set<string>();
  return photos.filter(photo=>{
    if (typeof photo.image!=="string" || !/^\/api\/photos\/[a-zA-Z0-9_.%-]+$/.test(photo.image) ||
        typeof photo.created_at!=="string") return false;
    const key=photoKey(photo);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a,b)=>{
    const time=(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0);
    return time || photoKey(a).localeCompare(photoKey(b));
  });
}

export function photoKey(photo:LibraryPhoto) {
  return JSON.stringify([photo.image, photo.id]);
}

export function photosForAlbum(photos:LibraryPhoto[],album:Album) {
  return photos.filter(photo=>album==="All" ||
    (album==="Camera" ? photo.origin==="camera" : (photo.character ?? "Erika")===album));
}

export function groupPhotosByDate(photos:LibraryPhoto[],format:Intl.DateTimeFormat) {
  const groups=new Map<string,LibraryPhoto[]>();
  for (const photo of photos) {
    const date=new Date(photo.created_at);
    const label=Number.isNaN(date.getTime()) ? "Undated" : format.format(date);
    const group=groups.get(label);
    if (group) group.push(photo);
    else groups.set(label,[photo]);
  }
  return groups;
}
