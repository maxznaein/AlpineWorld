// Purely optical, on the existing backdrop. Fit one release to the actual
// inward face of the mountain ring rather than guessing a spot on the sky.
import {Vector4} from 'three'

export function releaseLine(geometry){
  const p=geometry.attributes.position,cols=288
  const from=new Vector4(0,0,0,0),to=new Vector4(0,0,0,0);let best=-Infinity
  // The front third of the ring lies beyond the entire playable valley.
  for(let col=-39;col<=39;col+=2){
    const i=(col+cols)%cols,a=4*cols+i,b=cols+i
    const y=p.getY(a),drop=y-p.getY(b),run=Math.hypot(p.getX(a)-p.getX(b),p.getZ(a)-p.getZ(b))
    if(drop<65||run<14||drop/run<.45)continue
    const score=y-.18*Math.abs(p.getX(a))-Math.max(0,drop/run-4)*35
    if(score<=best)continue
    best=score;from.set(p.getX(a),y,p.getZ(a),1);to.set(p.getX(b),p.getY(b),p.getZ(b),1)
  }
  return {faceHead:{value:from},faceFoot:{value:to}}
}

export function faceWeather(out,c,clock,light,quiet){
  if(quiet||c.m.weather===5||c.m.dark||c.m.weather===3)return out.set(-1,0,0,0)
  const seed=(c.seed??c.m.seed)>>>0,period=257+seed%107,first=30+seed%77
  const age=(clock-first)%period
  const hour=c.day?.day?.hour
  const morning=light?light.morning:(hour===0||hour==null&&c.m.weather===4?1:0)
  const amber=light?light.late:(hour===4||hour==null&&c.m.weather===2?.35+.65*Math.min(clock/320,1):0)
  return out.set(c.m.snow>=12&&clock>=first&&age<22?age/22:-1,morning,amber,1)
}

// Shared by the far sky and its two distant rings only. No on-piste fragment
// uses these uniforms; no particle, terrain pass or near-camera fog volume.
export const faceAir=/* glsl */`
uniform vec4 faceWeather;
float crestPulse(float az,float clock){
  float beat=.5+.33*sin(clock*.077+az*4.1)+.17*sin(clock*.117-az*7.3);
  return mix(1.,.46+2.15*smoothstep(.48,.86,beat),faceWeather.w);
}
`

export const faceSnow=/* glsl */`
uniform vec4 faceHead,faceFoot;
vec3 farFaceLife(vec3 colour,vec3 p,float cover,vec3 normal,vec3 sun,vec3 eye){
  if(faceWeather.w<.5)return colour;
  if(faceWeather.z>.001){
    // The shadow line climbs actual relief; west-facing snow above it catches
    // the last warm light. Never change the local light rig or groomed snow.
    float level=mix(.37,.94,faceWeather.z);
    float rim=smoothstep(level-.08,level+.04,cover)*smoothstep(-.16,.55,dot(normal,sun));
    colour=mix(colour,colour*mix(vec3(.86,.91,1.03),vec3(1.20,1.07,.92),rim),faceWeather.z*.67);
  }
  float phase=faceWeather.x;
  if(faceHead.w<.5||phase<0.||distance(eye.xz,p.xz)<700.)return colour;
  float v=(faceHead.y-p.y)/(faceHead.y-faceFoot.y);
  if(v<-.05||v>1.19||distance(p.xz,faceHead.xz)>distance(faceHead.xz,faceFoot.xz)+90.)return colour;
  vec2 axis=normalize(faceFoot.xz-faceHead.xz),side=vec2(-axis.y,axis.x);
  float crossline=dot(p.xz-faceHead.xz,side)-sin(clamp(v,0.,1.)*3.14159)*9.;
  float reach=smoothstep(0.,.80,phase),along=v-reach;
  float fan=5.+17.*reach;
  if(abs(crossline)>fan*2.5||along<-.58||along>.23)return colour;
  vec2 uv=vec2(crossline/fan,v);
  float grains=texture2D(grain,uv*vec2(.24,3.08)+vec2(.41-phase*.27,.18-phase*1.5)).g;
  float lobe=uv.x+.31*sin(v*20.+phase*4.)+.51*(grains-.5);
  float nose=exp(-1.35*lobe*lobe-91.*along*along);
  float wake=(1.-smoothstep(.24,1.26,abs(lobe)))*smoothstep(-.58,-.17,along)*(1.-smoothstep(-.15,.01,along));
  float edge=smoothstep(.0,.12,phase)*(1.-smoothstep(.75,1.,phase));
  float load=clamp((nose*(.56+.70*grains)+wake*(.20+.37*grains))*edge,0.,1.);
  return mix(colour,mix(vec3(.68,.74,.80),vec3(.95,.96,.96),smoothstep(.16,.79,grains)),load*.85);
}
`
