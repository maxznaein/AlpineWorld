// The bank keeps the existing snow and sound systems. A little scoured, thin
// cover makes a blue glaze; thaw makes corn snow wet; deeper snow stays loose.
// These are presentation weights, never inputs to edge grip, speed or records.
const unit=v=>Math.min(1,Math.max(0,v))
const smooth=(lo,hi,x)=>{const t=unit((x-lo)/(hi-lo));return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t

// Echoed by the ground shader below, with the same world coordinates and
// weather samples. The open mountain supplies the distance to the NEAREST
// piste, not the centerline the rider most recently followed.
export function offpisteSound(c,r){
  if(!c||c.mode!=='free'||!r?.contact||r.down||r.crash||!(r.speed>0))return r
  const {x,d}=r
  const edge=c.border?c.border(x,d):Math.abs(x-c.center(d))-c.half(d)
  if(!(edge>1.8))return r
  if(c.tow&&d>=c.tow.d0-6&&d<=c.tow.d1+6&&Math.abs(x-c.tow.at(d)-.9)<3.1)return r
  const s=r.snow||r,blend=smooth(1.8,4,edge)
  const wet=smooth(.12,.7,s.wet||0)
  const bare=unit(1.25-c.m.snow/26)*(c.m.weather===5?.5:1)
  const wind=.5+.25*Math.sin(.19*x+.061*d)+.25*Math.sin(.37*x-.12*d)
  const glaze=Math.max(s.ice||0,smooth(.10,.76,(s.crust||0)*1.5+bare*.95-(s.soft||0)*.10)*smooth(.25,.7,wind))*(1-wet)
  const loose=(1-glaze)*(1-wet)*(.6+.4*(s.soft||0))*(1-(r.rock||0))
  // A view of this rider for MountainSound only. The prototype keeps every
  // other live field (including board/fall/landing) without copying the rider.
  let heard=views.get(r)
  if(!heard){heard=Object.create(r);heard.snowFeel={groomed:0,ice:0,soft:0};views.set(r,heard)}
  heard.ice=mix(r.ice||0,glaze,blend)
  heard.wet=mix(r.wet||0,wet,blend)
  heard.soft=mix(r.soft||0,loose,blend)
  heard.sink=mix(r.sink||0,.19*loose,blend)
  heard.snowFeel.ice=blend*glaze*.75
  heard.snowFeel.soft=blend*loose*.82
  return heard
}
const views=new WeakMap()

// Reuse vCond, the nearest-piste border, and the textures already fetched by
// SnowField / OpenGround. No extra meshes, samples, buffers or screen effects.
export const bankSnowShader=`
  float bankLoose=0.,bankWet=0.;
  if(border>1.8&&length(vViewPosition)<60.&&towLane<.999){
    float bank=smoothstep(1.8,4.,border)*(1.-towLane)*(1.-smoothstep(40.,60.,length(vViewPosition)));
    float soak=smoothstep(.12,.7,vCond.w);
    float scoured=.5+.25*sin(.19*at.x+.061*at.y)+.25*sin(.37*at.x-.12*at.y);
    float glaze=max(vCond.x,smoothstep(.10,.76,1.5*vCond.z+.95*bare-.10*vCond.y)*smoothstep(.25,.7,scoured))*(1.-soak);
    bankLoose=bank*(1.-glaze)*(1.-soak)*(.6+.4*vCond.y);
    bankWet=bank*soak;
    ice=mix(ice,glaze,bank);
    wet=mix(wet,soak,bank);
    soft=mix(soft,(1.-glaze)*(1.-soak)*(.6+.4*vCond.y),bank);
  }`

// Pooled meltwater darkens the hollows between grains; powder is chalkier
// on each windward lip. The ice path uses the base shader's scrape and sheen.
export const bankGrainShader=`
  snow*=1.+bankLoose*(.047+.22*(hollows.b-.5));
  snow*=1.-bankWet*(.077+.16*(1.-surface.g)*(.5+.5*hollows.g));`
