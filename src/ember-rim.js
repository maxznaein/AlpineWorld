// A collapsed shoulder and a split medial fan, in metres on the distant
// visual caldera. Do not touch the skiable terrain or the panorama atlas.
const {sin,cos,exp,abs}=Math
const bell=x=>exp(-x*x)
export function brokenFlank(angle,r,rough){
  const z=cos(angle),x=sin(angle),front=(1-z)*.5
  // The nearer face slipped in two stages; its scarp ends in a debris fan.
  const fan=bell((r-.64)/.23)*front
  const cut=x+.26+sin(r*7.2)*.072+(rough-.5)*.048
  const spine=bell((cut+.10)/.093)+.64*bell((cut-.17)/.086)
  return fan*(51*spine-119*bell(cut/.087))+
    bell((r-.409)/.086)*(62*bell((x+.64)/.22)-66*bell((x-.29)/.18))*(.5+.5*front)
}
export const emberBeds=`
  // Two sizes of exposed flows. Seam positions break at vertical joints
  // and fade with pixel footprint, never ringing the whole mountain.
  float fallLine=atan(local.x,-local.z);
  float branch=3.9*fallLine+.0039*local.y+.83*ribs+.22*scoria;
  float cut=1.-smoothstep(.08,.40,abs(sin(branch+1.7*sin(2.3*fallLine))));
  float fanSnow=cut*smoothstep(.23,.63,n.y)*(1.-smoothstep(.77,.97,n.y))*
    smoothstep(.20,.44,lavaZone.x)*(1.-smoothstep(.90,1.02,lavaZone.x));
  float horizon=(local.y+.085*local.x-.112*local.z)/33.+.89*ribs+.42*scoria+.26*floor(4.*ribs);
  float line=fract(horizon),aaBed=clamp(fwidth(horizon),.018,.27);
  float bare=smoothstep(.31,.67,1.-n.y)*smoothstep(.18,.59,scoria)*resolveRock;
  float ledge=(1.-smoothstep(.04,.11+aaBed,abs(line-.47)))*bare;
  float recess=(1.-smoothstep(.055,.15+aaBed,abs(line-.66)))*bare;
  ash*=1.+.24*ledge-.34*recess-.12*cut;
  ash=mix(ash,vec3(.39,.30,.29)*(.78+.36*light),.28*bare*smoothstep(.34,.72,chips));
  snow=clamp(snow+.73*fanSnow*(.67+.33*plate)-.16*ledge,0.,1.);
`
