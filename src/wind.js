import {clamp,mix,smooth,random} from './trails.js'
const {sin,cos,PI}=Math

// One deterministic wind field per course. The same expression runs in the
// simulation, the particle systems and (as GLSL) on the trees, so a gust that
// bends the forest is the same gust that streaks the snowfall and slows a
// rider. Nothing here depends on the frame rate or on a random source.
//
// Mean speed and gust amplitude in metres per second, then the bearing the
// air travels toward, measured from the fall line (0 blows straight down the
// piste, +PI/2 blows toward +x). Values follow typical resort conditions:
// a calm valley day is 2 to 4 m/s, an exposed glacier 6 to 9 m/s with gusts
// roughly half as strong again, and lifts begin to slow near 15 m/s.
const climate=[
  [3.1,3.3, 1.86],   // Vento · sunny valley breeze across the slope
  [6.4,5.9, 1.22],   // Arolla · clear and exposed, steady glacier wind
  [2.3,2.5,-1.74],   // Kestrel · calm evening with the odd puff
  [4.4,4.6,-2.13],   // Asahi · snow showers pushed along the hill
  [3.5,4.0, 2.42],   // Lumière · cold air draining at sunrise
  [7.0,6.6,-1.13]    // Boreal · arctic night, long strong gusts
]
// Snow starts to move along the surface at about 6 m/s. Loose, cold powder
// lifts a little earlier than settled snow.
export const driftThreshold=5.6
// Share of the open-slope wind that reaches the piste inside mature forest.
// Under a closed canopy it is nearer a quarter, but a piste is a wide cut.
export const shelter=.34

// Mean, gust and bearing for a mountain, before the day's weather scales it.
export const windOf=m=>m.wind??climate[m.weather]??climate[0]
export function makeWind(m,seed=1){
  const [mean,amp,bearing]=windOf(m)
  const rng=random(seed*29+7)
  const phase=[rng()*6.283,rng()*6.283,rng()*6.283]
  // World axes: x across the hill, z = -d. A bearing of zero is downhill.
  const dx=sin(bearing),dz=-cos(bearing)
  // Gust fronts travel downwind a little faster than the mean flow.
  const travel=Math.max(3,mean*1.25)
  function gust(t,x,z){
    const u=t-(x*dx+z*dz)/travel
    const n=.55*sin(.39*u+phase[0])+.30*sin(.97*u+phase[1])+.15*sin(2.3*u+phase[2])
    return smooth(-.2,.86,n)
  }
  // Fills and returns `out`: unit direction, speed and the 0..1 gust level.
  function sample(t,x,z,exposure=1,out={}){
    const g=gust(t,x,z)
    const u=t-(x*dx+z*dz)/travel
    const veer=.2*sin(.11*u+phase[1])+.09*sin(.53*u+phase[2])
    const c=cos(veer),s=sin(veer)
    out.x=dx*c-dz*s
    out.z=dx*s+dz*c
    out.gust=g
    out.speed=(mean*(.74+.07*sin(.071*u+phase[0]))+amp*g)*mix(shelter,1,clamp(exposure))
    return out
  }
  // Values for shaders that evaluate the same gust on the GPU.
  const uniforms=()=>({windDir:{value:[dx,dz]},windMean:{value:mean},windAmp:{value:amp},
    windTravel:{value:travel},windPhase:{value:phase},windTime:{value:0}})
  return {mean,amp,bearing,dx,dz,travel,phase,gust,sample,uniforms}
}

// Matches gust() above. `gustAt` takes a world-space xz position.
export const windGLSL=`
uniform vec2 windDir;
uniform vec3 windPhase;
uniform float windMean,windAmp,windTravel,windTime;
float gustAt(vec2 p){
  float u=windTime-dot(p,windDir)/windTravel;
  float n=.55*sin(.39*u+windPhase.x)+.30*sin(.97*u+windPhase.y)+.15*sin(2.3*u+windPhase.z);
  return smoothstep(-.2,.86,n);
}
float windAt(vec2 p){
  float u=windTime-dot(p,windDir)/windTravel;
  return windMean*(.74+.07*sin(.071*u+windPhase.x))+windAmp*gustAt(p);
}`
