// Loose snow belongs to the local rider's existing cloth, not another model.
// Both rendering rigs already know their rest coordinates and garment identities.
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n))
export const snowing=w=>w.fx?.snow??w.c?.m?.snowing??(w.c?.m?.weather===3)
export function dustStep(s,w,r,dt){
  const ride=w.mode==='ride',falls=r.falls||0,down=r.crash?r.crash.phase!=='grab':!!r.down
  if(ride){
    if(s.run!==r){s.run=r;s.falls=falls;s.down=false} // an old counter is not a new impact when a rig is re-equipped
    if(r.crash&&!down)s.falls=falls // still losing the edge: the snow comes when they hit it
    // Detect the impact once, not once per grounded frame. Honour classic falls too.
    if(falls>s.falls||down&&!s.down){
      s.contact=clamp(Math.max(s.contact,.70+.22*clamp((r.crash?.speed??r.speed??0)/20)))
      s.side=Math.sign(r.crash?.side||r.downSide||1)
    }
    s.falls=falls;s.down=down
  }
  const speed=ride?clamp((r.speed||0)/22):0
  s.contact*=Math.exp(-dt*(.010+.043*speed))
  const outdoorLift=w.mode==='lift'&&(w.liftRide==='chair'||w.liftRide==='drag')&&!w.liftOff
  const settle=outdoorLift&&snowing(w)&&w.snowFX!==false
  s.cap=settle?.39-(.39-s.cap)*Math.exp(-dt/22):s.cap*Math.exp(-dt*(.009+.078*speed))
}
const helpers=`
uniform vec3 b2Dust;
float b2Hash(vec3 k){k=fract(k*.1031);k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
float b2Noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(b2Hash(i),b2Hash(i+vec3(1,0,0)),f.x),mix(b2Hash(i+vec3(0,1,0)),b2Hash(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(b2Hash(i+vec3(0,0,1)),b2Hash(i+vec3(1,0,1)),f.x),mix(b2Hash(i+vec3(0,1,1)),b2Hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 b2Clinging(vec3 dye,vec3 p,vec3 n,float area,float cap,float side){
 if(area<.01||b2Dust.x+b2Dust.y<.008)return dye;
 float grainField=.30*b2Noise(22.*p)+.34*b2Noise(70.*p)+.36*b2Noise(190.*p);
 float up=smoothstep(.06,.82,n.y);
 float hit=b2Dust.x*(.58+.16*side*b2Dust.z+.21*up);
 float cover=smoothstep(.45,.95,grainField+.69*hit-.32)*smoothstep(.02,.48,hit)
 + b2Dust.y*cap*up*smoothstep(.25,.70,grainField);
 float grains=mix(.91,1.,b2Noise(162.*p));
 return mix(dye,vec3(.73,.82,.91)*grains,min(.8,cover)*area);
}`
const hook=(material,hero,rig,u)=>{
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey,oldKey=key.call(material)
  const vs=hero?'':'varying vec3 b2N;flat varying float b2Helmet;\n'
  const fs=hero?`{
  float coat=step(.5,vBind.y)*step(P,.45),lid=step(.5,P)*step(P,1.45)*smoothstep(1.66,1.735,vBind.y)*(1.-heroLens);
  float shoulders=coat*smoothstep(1.26,1.46,vBind.y);
  diffuseColor.rgb=b2Clinging(diffuseColor.rgb,vBind,normalize(vBindN),max(coat,lid),max(shoulders,lid),clamp(vBind.x*4.,-1.,1.));
}`:`{
  float garmentTag=step(.0015,vGloss)*step(vGloss,.0085),glove=1.-step(.001,abs(vGloss-.30)),helmet=b2Helmet*step(.99,vGloss)*smoothstep(.01,.09,vTextile.y);
  float shoulders=(1.-step(.00051,abs(vGloss-.002)))*smoothstep(.3,.45,vTextile.y);
  diffuseColor.rgb=b2Clinging(diffuseColor.rgb,vTextile,normalize(b2N),max(max(garmentTag,glove),helmet),max(shoulders,helmet),clamp(vTextile.x*5.,-1.,1.));
}`
  const altered=function(s,...rest){
    compile.call(this,s,...rest);s.uniforms.b2Dust=u
    if(!hero)s.vertexShader=vs+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nb2N=normal;b2Helmet=abs(skinIndex.x-'+Number(rig.ids.head).toFixed(1)+')<.5?1.:0.;')
    s.fragmentShader=vs+helpers+'\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',fs+'\n#include <roughnessmap_fragment>')
  }
  material.onBeforeCompile=altered;material.customProgramCacheKey=()=>oldKey+'|b2-snow-'+(hero?'outfit':'suit');material.needsUpdate=true
  return ()=>{if(material.onBeforeCompile===altered){material.onBeforeCompile=compile;material.customProgramCacheKey=key;material.needsUpdate=true}}
}
const dry=.42 // outfit.js: what it carries on a dry day
export class ColdClothes{
  constructor(){this.s={contact:0,cap:0,side:1};this.u={value:[0,0,1]};this.undo=[]}
  update(w,r,dt){
    if(!w.rider?.ids)return
    if(this.rig!==w.rider){this.dispose();this.rig=w.rider;this.s={contact:0,cap:0,side:1}}
    dustStep(this.s,w,r,dt)
    if(!this.undo.length&&this.s.contact+this.s.cap>.008){
      for(const [m,hero] of [[w.rider.figure?.material,false],[w.rider.hero?.material,true]])if(m)this.undo.push(hook(m,hero,w.rider,this.u))
    }
    // The new outfit lets snow settle in its own folds (outfit.js): only more of it.
    const folds=w.rider.garb?.material.userData.u.snow;if(folds)folds.value=dry+.45*this.s.contact+.3*this.s.cap
    const v=this.u.value;v[0]=this.s.contact;v[1]=this.s.cap;v[2]=this.s.side
  }
  hide(){this.u.value[0]=this.u.value[1]=0}
  dispose(){for(const fn of this.undo)fn();this.undo.length=0;this.hide();this.rig=null}
}
