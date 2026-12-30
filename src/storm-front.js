// Visual storm fronts only. Course wind/physics, marker positions and the snow surface are read-only.
const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
const coated=new WeakMap()
const clamp=x=>Math.max(0,Math.min(1,x))
export const snowstorm=c=>c?.day?.sky?c.day.sky.id==='snow':!!(c?.m?.snowing??(c?.m?.weather===3))
export function frontAt(c,t,x,d){
  const w=c.wind,phase=t-(x*w.dx-d*w.dz)/Math.max(8,w.travel*1.6)
  const n=clamp(.44+.35*Math.sin(phase*.19+w.phase[0])+.21*Math.sin(phase*.31+w.phase[1])+.22*w.gust(t,x,-d))
  return n*n*(3-2*n)
}
// Exponential fog with the hillside shader's strongest (1.45x) valley term.
// At least 72% contrast survives *fog* at the next marker, not through solid objects.
export const densityAt=(base,pulse,metres)=>Math.min(base*(.59+1.51*pulse),Math.sqrt(-Math.log(.72)/1.45)/Math.max(1,metres))
function markerRange(s,r,eye){
  const poles=s.poles;let lo=0,hi=poles.length
  while(lo<hi){const mid=(lo+hi)>>1;if(poles[mid].d<r.d)lo=mid+1;else hi=mid}
  // Pick the nearest actual forward marker, including forked pistes. The angle of
  // the track and the camera's setback both matter on an open mountain.
  let best=Infinity
  for(let i=lo;i<poles.length&&poles[i].d+eye.z<best;i++){
    const p=poles[i],dist=Math.hypot(eye.x-p.x,eye.y-p.y,eye.z+p.d);if(dist<best)best=dist
  }
  return Number.isFinite(best)?best:85
}
// Only premium wear materials, on a stormy course, acquire this variant. Reuse
// their existing grain and world-normal varyings. Never paint grade ink/reflectors.
function coat(mat,sign,state){
  if(!mat||coated.get(mat)===state)return
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.uniforms.c3Rime=state.coat
    shader.fragmentShader='uniform vec3 c3Rime;\n'+shader.fragmentShader.replace('diffuseColor.rgb*=amount;',`diffuseColor.rgb*=amount;
      if(c3Rime.z>0. && ${sign?'(vPropFinish<2.5)':'(vPropFinish>8.5 && vPropFinish<9.5 && vPropAt.y<1.12)'}){
        float nose=dot(n.xz,c3Rime.xy);
        float fringe=smoothstep(.24,.73,nose+.45*(mineral-.5)+.18*(fine-.5));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.76,.82)*(.87+.16*fine),fringe*c3Rime.z);
      }`)
  }
  mat.customProgramCacheKey=()=>key+'|c3-rime-'+Number(sign);mat.needsUpdate=true;coated.set(mat,state)
}
function air(s,w,pulse,active,metres=0){
  const c=w.c,wind=w.scenery.forest?.wind,sky=w.sky.storm
  const fog=active?densityAt(s.density,pulse,metres):s.density
  // Fog is squared wherever it is drawn: below nought says that it is a storm's, whose lulls are not clear air (alpine.js clearAir).
  w.scene.fog.density=active?-fog:fog;if(sky)sky.stormDensity.value=fog
  if(wind){wind.windMean.value=c.wind.mean*(1+.17*pulse);wind.windAmp.value=c.wind.amp*(1+.47*pulse)}
  w.fx.stormPulse=active?pulse:null
  s.coat.value[2]=active?s.rime:0
}
export function stormFrame(w,r,dt){
  const c=w.c
  if(w.front?.c!==c)w.front=null
  const on=r&&w.localAmbience&&w.rung<2&&!w.calm&&!reduced?.matches&&!w.cut&&!w.vrView&&!w.renderer.xr?.isPresenting&&w.snowFX!==false&&snowstorm(c)
  let s=w.front
  if(!on){if(s?.active){air(s,w,0,false);s.active=false}return}
  if(!s){
    const poles=[]
    for(const q of w.scenery.sections)for(const p of q.plan?.poles||[])poles.push({x:p.x,d:p.d,y:c.heightAt(p.x,p.d)+1.45})
    poles.sort((a,b)=>a.d-b.d)
    s=w.front={c,poles,density:w.scene.fog.density,coat:{value:[-c.wind.dx,-c.wind.dz,0]},rime:.26}
  }
  const t=w.wind??w.time,p=frontAt(c,t,r.x,r.d)
  s.active=true;s.rime+=(.49+.39*p-s.rime)*(1-Math.exp(-Math.max(0,Math.min(.12,dt))*.12))
  const sc=w.scenery,sign=sc.signs
  coat(sc.roughMaterial,false,s);coat(sc.trimMaterial,false,s);coat(sign?.detailed||sign?.worn,true,s)
  air(s,w,p,true,markerRange(s,r,w.camera.position))
}
