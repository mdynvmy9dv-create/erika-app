import type {PhotoCharacter} from "./character-photo-identity.ts";
import type {PhotoConfig} from "./erika-photo.ts";

type Subject = {character:PhotoCharacter; identity:PhotoConfig|null; wardrobe?:string};

export function planGroupPhoto(subjects:Subject[], scene:string) {
  if (subjects.length<2 || subjects.length>3 || new Set(subjects.map(subject=>subject.character)).size!==subjects.length) {
    throw Error("Choose two or three distinct characters.");
  }
  if (!scene.trim() || scene.length>2000) throw Error("Enter a scene description.");
  const versions = new Set<string>();
  const positions = subjects.length===2 ? ["left","right"] : ["left","center","right"];
  const passes = subjects.map(({character,identity,wardrobe},index)=>{
    if (!identity) throw Error(character+" has no approved identity.");
    if (versions.has(identity.version)) throw Error("Each subject needs a different identity version.");
    versions.add(identity.version);
    return {
      character,position:positions[index],
      region:{left:index/subjects.length,right:(index+1)/subjects.length,top:0,bottom:1},
      identity:{model:identity.model,version:identity.version,trigger:identity.trigger},
      wardrobe:wardrobe?.trim() || undefined,
      preserveOutsideMask:true,
    };
  });
  return {
    scene:scene.trim(),strategy:"separate-then-compose",renderEnabled:false,passes,
    review:["Compare each face, hair and full-body proportions to its solo control.","Check for identity swaps or similar faces when subject order changes.","Keep approved subject pixels intact during final background and edge harmonization."],
  };
}
