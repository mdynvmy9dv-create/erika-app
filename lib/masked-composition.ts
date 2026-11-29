type Layer = { rgba:Uint8Array; mask:Uint8Array };

export function composeIsolatedLayers(background:Uint8Array,width:number,height:number,layers:Layer[]) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width<1 || height<1 ||
      width*height>16_000_000 || background.length!==width*height*4 || layers.length<2 || layers.length>3) {
    throw Error("Invalid shared canvas.");
  }
  const output=background.slice();
  for(const layer of layers) {
    if(layer.rgba.length!==background.length || layer.mask.length!==width*height) throw Error("Invalid subject layer.");
  }
  for(let i=0;i<width*height;i++) {
    const subjects=layers.filter(layer=>layer.mask[i]>0);
    if (subjects.length>1) throw Error("Subject masks overlap.");
    const layer=subjects[0];
    if (!layer) continue;
    const weight=(layer.mask[i]/255)*(layer.rgba[i*4+3]/255);
    const baseAlpha=background[i*4+3]/255;
    const alpha=weight+(1-weight)*baseAlpha;
    if (!alpha) continue;
    for(let channel=0;channel<3;channel++) {
      output[i*4+channel]=Math.round((layer.rgba[i*4+channel]*weight+background[i*4+channel]*(1-weight)*baseAlpha)/alpha);
    }
    output[i*4+3]=Math.round(alpha*255);
  }
  return output;
}
