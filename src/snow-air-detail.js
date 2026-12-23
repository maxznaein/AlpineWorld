// Wind-stripped bough snow and airborne ice only. No marks, terrain-material,
// physics, collision or random-stream changes; all particles belong to v62 pools.
const sat=x=>Math.min(1,Math.max(0,x))
const reduced=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)')
export function airSnowFrame(w){
 const f=w.fx;if(!f)return
 const local=w.localCold??w.localAmbience
 f.airDetail=Number(!!local&&w.rung<=1&&w.snowFX!==false&&!w.calm&&!reduced?.matches&&!w.cut&&!w.vrView&&!w.renderer?.xr?.isPresenting)
 const m=w.c?.m,u=w.sky?.material?.uniforms,dir=u?.sunDir?.value
 f.airDirection=dir
 f.airSun=f.airDetail&&m&&!m.dark&&m.weather!==3&&m.weather!==5&&dir?.y>0?sat((u.sunSeen?.value??1)*(w.c.day?.sun??1)):0
 f.airClock=w.time||0
}
// A cornice within one crown fractures along a common lip: a few angular plates
// lead the fall; the pale flour leaves from almost the same place a little later.
export function branchLip(x,y,z,h,wind,ground){
 const n=Math.sin(x*.127+z*.283+y*1.13)*4375.13,angle=(n-Math.floor(n))*Math.PI*2
 return {x:x+Math.cos(angle)*h*.087,z:z+Math.sin(angle)*h*.087,y,dx:Math.cos(angle),dz:Math.sin(angle),wind:Math.min(5,wind?.speed||0),floor:ground}
}
export function shapeRelease(v,j,h,lip){
 const seed=v.seed,across=(seed-.5)*Math.min(1.35,h*.095),out=(v.z-lip.z)*.09
 v.x=lip.x+lip.dz*across+lip.dx*out;v.z=lip.z-lip.dx*across+lip.dz*out;v.y=lip.y+(v.y-lip.y)*.20
 v.b4Delay=v.cloud?.065+.22*seed:0;v.b4Floor=lip.floor
 if(v.cloud){
   v.size*=.66+.22*seed;v.opacity*=.68+.1*seed
   v.vx=lip.dx*(.14+.055*lip.wind)+.24*v.vx;v.vz=lip.dz*(.14+.055*lip.wind)+.24*v.vz
   v.vy=-.10-.42*seed
 }else{
   v.size=Math.min(.23,.085+.0037*h+.06*seed);v.vy-=.32+.46*seed
   v.vx+=lip.dx*(.39+.15*j);v.vz+=lip.dz*(.39+.15*j)
 }
}
export function branchReady(v,dt,on){
 if(v.b4Floor==null)return true
 if(!on||v.y<=v.b4Floor+.06){v.life=0;return false}
 if(v.b4Delay>0){v.b4Delay=Math.max(0,v.b4Delay-dt);return false}
 return true
}
// Encode only the branch batch; never reinterpret a grain of piste spray or ambient snow.
export const branchVertexBits='sprite.y=fract(custom.z);b4Plate=step(1.5,custom.z);'
export const branchShape=`
 if(b4Plate>.5){
   vec2 p=2.*xy;float t=sprite.y*6.283,c=cos(t),s=sin(t);p=mat2(c,-s,s,c)*p;
   float cut=max(abs(p.x)*.9+abs(p.y)*1.24,abs(p.y)*1.65+.12*p.x);
   a=1.-smoothstep(.63,.95,cut);a*=.79+.20*smoothstep(-.3,.06,p.y+.24*p.x);
 }`
export const facetLight=`
 b4Ice=0.;
 if(b4Sun>.001&&motion.w<.75&&custom.z>.63){
   // A few tilted plates briefly line up with the sun and observer. Continuous
   // tumbling, not frame RNG; the original point footprint is never enlarged.
   float yaw=custom.z*117.+b4Time*(1.6+custom.z),tilt=.30+.62*fract(custom.z*79.);
   vec3 n=normalize(vec3(cos(yaw)*tilt,.58,sin(yaw)*tilt));
   vec3 hs=b4Light+normalize(cameraPosition-position);
   float k=dot(n,hs*inversesqrt(max(.001,dot(hs,hs))));
   b4Ice=b4Sun*(1.-motion.w)*smoothstep(.89,.985,k);
 }`
