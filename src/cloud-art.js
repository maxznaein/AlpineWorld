import * as T from 'three'

// A small seamless, low-frequency field made once for premium cloud art.
// Snow and the old wet/night sky still use their original grain map.
const SIZE=128
const fade=t=>t*t*t*(t*(6*t-15)+10)
const mix=(a,b,t)=>a+(b-a)*t
function cloudValue(x,y,period,salt){
  const i=Math.floor(x),j=Math.floor(y),a=fade(x-i),b=fade(y-j)
  const hash=(u,v)=>{
    u=(u%period+period)%period;v=(v%period+period)%period
    let h=Math.imul(u^salt,374761393)^Math.imul(v+97,668265263)
    h=Math.imul(h^(h>>>13),1274126177)
    return ((h^(h>>>16))>>>0)*2.3283064365386963e-10
  }
  return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b)
}
export function cloudAtlasBytes(){
  const bytes=new Uint8Array(SIZE*SIZE*4)
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    // Macro water content, smaller domes and fine ice curl. The smallest
    // scales can colour a billow but never cut a new hole in its silhouette.
    const u=(x+.5)/SIZE,v=(y+.5)/SIZE,at=4*(x+y*SIZE)
    bytes[at]=Math.round(255*(.72*cloudValue(u*7,v*7,7,87)+.28*cloudValue(u*14,v*14,14,269)))
    bytes[at+1]=Math.round(255*(.63*cloudValue(u*10,v*10,10,141)+.37*cloudValue(u*19,v*19,19,195)))
    bytes[at+2]=Math.round(255*(.65*cloudValue(u*11,v*11,11,331)+.35*cloudValue(u*23,v*23,23,457)))
    bytes[at+3]=255
  }
  return bytes
}
let atlas
export function daylightAtlas(){
  if(atlas)return atlas
  atlas=new T.DataTexture(cloudAtlasBytes(),SIZE,SIZE,T.RGBAFormat)
  atlas.name='Premium cloud density'
  atlas.wrapS=atlas.wrapT=T.RepeatWrapping
  atlas.magFilter=T.LinearFilter
  atlas.minFilter=T.LinearMipmapLinearFilter
  atlas.generateMipmaps=true
  atlas.needsUpdate=true
  return atlas
}
