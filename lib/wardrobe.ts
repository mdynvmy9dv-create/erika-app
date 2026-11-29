export const slots = ["top", "bottom", "dress", "shoes", "layer", "accessory"] as const;
export const occasions = ["casual", "work", "gym", "swim", "lounge", "evening"] as const;
type Occasion = typeof occasions[number];
export type Item = { id: string; slot: typeof slots[number]; name: string; color: string; material: string; style: string; occasions: Occasion[]; weather: string[]; favorite?: boolean; approved: boolean };
export type Outfit = { id: string; name: string; items: string[]; favorite: boolean; approved: boolean };
export type Closet = { items: Item[]; outfits: Outfit[]; preferences: string[] };
export type Wear = { day: string; occasion: Occasion; items: string[]; description: string; outfit?: string; reason?: string; changedAt?: string; changes?: number };

const clean = (value: unknown, limit = 120): value is string =>
  typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= limit && !/[\x00-\x1f<>]/.test(value);
const id = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9-]{1,70}$/.test(value);
const list = (value: unknown, max: number): value is unknown[] => Array.isArray(value) && value.length <= max;
const unique = (value: string[]) => new Set(value).size === value.length;

export function parseCloset(value: unknown): Closet {
  if (!value || typeof value !== "object") throw Error("Invalid wardrobe.");
  const {items, outfits, preferences} = value as Closet;
  if (!list(items, 200) || !list(outfits, 150) || !list(preferences, 20) ||
      !preferences.every(pref => clean(pref, 40))) throw Error("Invalid wardrobe lists.");
  for (const entry of items) {
    if (!entry || !id(entry.id) || !slots.includes(entry.slot) ||
        ![entry.name, entry.color, entry.material, entry.style].every(field => clean(field)) ||
        !list(entry.occasions, 6) || !entry.occasions.length || !entry.occasions.every(tag => occasions.includes(tag)) ||
        !list(entry.weather, 3) || !entry.weather.every(tag => ["warm", "cool", "wet"].includes(tag)) ||
        (entry.favorite !== undefined && typeof entry.favorite !== "boolean") ||
        typeof entry.approved !== "boolean") throw Error("Invalid clothing item.");
  }
  const byId = new Map(items.map(item => [item.id, item]));
  if (byId.size !== items.length) throw Error("Clothing item IDs must be unique.");
  for (const entry of outfits) {
    if (!entry || !id(entry.id) || !clean(entry.name) || typeof entry.favorite !== "boolean" ||
        typeof entry.approved !== "boolean" || !list(entry.items, 10) || !entry.items.every(item => id(item) && byId.has(item)) ||
        !unique(entry.items)) throw Error("Invalid outfit or missing garment.");
    const members = entry.items.map(item => byId.get(item)!);
    if (!complete(members)) throw Error("An outfit needs a dress or a top and bottom.");
  }
  if (!unique(outfits.map(outfit => outfit.id))) throw Error("Outfit IDs must be unique.");
  return {
    items: items.map(({id,slot,name,color,material,style,occasions,weather,favorite,approved}) => ({id,slot,name,color,material,style,occasions,weather,favorite,approved})),
    outfits: outfits.map(({id,name,items,favorite,approved}) => ({id,name,items,favorite,approved})),
    preferences,
  };
}

function complete(items: Item[]) {
  const base = items.filter(item => ["top","bottom","dress"].includes(item.slot));
  return (base.length === 1 && base[0].slot === "dress") ||
    (base.length === 2 && base.some(item => item.slot === "top") && base.some(item => item.slot === "bottom"));
}

export function chooseOutfit(closet: Closet, day: string, occasion: Occasion, weather: string, current: Wear | null, change = false): Wear | null {
  if (current?.day === day && !change) return current;
  const possible = closet.items.filter(item =>
    !(occasion==="gym" && item.slot==="shoes" && /\b(?:boots?|heels?|stilettos?|slippers?|platforms?)\b/i.test(item.name+" "+item.style)) &&
    item.approved && item.occasions.includes(occasion) &&
    (!weather || !item.weather.length || item.weather.includes(weather)));
  const options = new Map(possible.map(item => [item.id, item]));
  const pick = (slot: Item["slot"], salt: number) => {
    const available = possible.filter(item => item.slot === slot);
    const preferred = available.filter(item => item.favorite || closet.preferences.some(pref =>
      [item.color, item.style].some(field => field.toLowerCase().includes(pref.toLowerCase()))));
    const pool = preferred.length && salt % 3 !== 1 ? preferred : available;
    return pool[Math.floor(salt / 3) % pool.length];
  };
  const date = Math.floor(Date.parse(day) / 86_400_000);
  const favorites = closet.outfits.filter(outfit => outfit.approved && outfit.favorite && outfit.items.every(item => options.has(item)));
  const favorite = favorites.length && date % 3 === 0 ? favorites[date % favorites.length] : undefined;
  const dress = pick("dress", date);
  const top = pick("top", date);
  const bottom = pick("bottom", date + 2);
  const base = dress && (!top || !bottom || date % 2 === 0) ? [dress] : [top, bottom];
  const matched = favorite ? favorite.items.map(item => options.get(item)!) :
    [...base, pick("shoes", date), weather && weather !== "warm" ? pick("layer", date) : undefined, pick("accessory", date)].filter(Boolean) as Item[];
  if (!complete(matched)) return null;
  return {day, occasion, items:matched.map(item => item.id), description:matched.map(item => item.name).join(", "), ...(favorite ? {outfit:favorite.id} : {})};
}

export function wardrobePhotoPrompt(prompt: string, wear: Wear | null) {
  return wear ? prompt + "\nCurrent outfit, use these garments exactly: " + wear.description : prompt;
}
