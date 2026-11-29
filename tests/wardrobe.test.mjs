import assert from "node:assert/strict";
import {test} from "node:test";
import {chooseOutfit, parseCloset, wardrobePhotoPrompt} from "../lib/wardrobe.ts";

const garment = (id, slot, occasion) => ({
  id,slot,name:id,color:"fixture",material:"fixture",style:"fixture",
  approved:true,occasions:[occasion],weather:["cool"],
});
const favorite = {id:"fixture-favorite",name:"Favorite",items:["a","c"],approved:true,favorite:true};
const catalog = parseCloset({
  items:[garment("a","top","gym"),garment("b","top","gym"),garment("c","bottom","gym"),garment("d","dress","evening")],
  outfits:[favorite],preferences:[],
});

test("catalog IDs are unique and outfits reference existing garments", () => {
  assert.throws(() => parseCloset({...catalog,items:catalog.items.slice(1)}), /missing garment/);
  assert.throws(() => parseCloset({...catalog,items:[...catalog.items,catalog.items[0]]}), /unique/);
});

test("daily wardrobe maintains a stable snapshot and can change with occasion", () => {
  const day = "2026-11-29";
  const gym = chooseOutfit(catalog, day, "gym", "cool", null);
  assert.ok(gym);
  assert.equal(chooseOutfit(catalog, day, "evening", "cool", gym), gym);
  const changed = chooseOutfit(catalog, day, "evening", "cool", gym, true);
  assert.equal(changed.occasion, "evening");
  assert.notDeepEqual(changed.items, gym.items);
  assert.ok(wardrobePhotoPrompt("Candid photo", changed).endsWith(changed.description));
  assert.equal(chooseOutfit(catalog, day, "evening", "wet", gym, true), null);
});

test("independent mix and match excludes unapproved clothing and honors favorites", () => {
  const day = "2026-11-27";
  assert.equal(chooseOutfit(catalog, day, "gym", "cool", null).outfit, favorite.id);
  const changed = {...catalog,items:catalog.items.map(item=>({...item,approved:item.id!=="a"}))};
  assert.deepEqual(chooseOutfit(changed, day, "gym", "cool", null).items, ["b","c"]);
});
