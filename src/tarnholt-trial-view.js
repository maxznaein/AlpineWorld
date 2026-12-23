// Enamel pennants cut from a shared hand-lettered atlas. Hidden distant signs cost no draws.
import * as T from 'three'
import {addFieldWaymarks} from './field-waymarks.js'
import {Parts,group,disposeTree,canvasTexture} from './mesh.js'
const dist=(r,p)=>Math.hypot(r.x-p.x,r.d-p.d)
export function createTrialSigns(world,course,trials){
  const root=group(world.scene),solid=new T.MeshLambertMaterial({vertexColors:true})
  root.name=(course.map?.name||'Tarnholt')+' field trials'
  const post=new Parts().block(0x695747,0,.82,-.105,.115,1.9,.12).block(0xcebe9e,0,.82,-.039,.051,1.87,.014).block(0xd7d0b9,0,1.52,0,1.3,.7,.085).geo()
  const atlasH=2**Math.ceil(Math.log2(Math.ceil(trials.sites.length/3)*208))
  const sign=canvasTexture(1024,atlasH,ctx=>{
    ctx.textAlign='center';ctx.textBaseline='middle'
    for(const [i,s] of trials.sites.entries()){
      const x=i%3*320,y=Math.floor(i/3)*208
      ctx.fillStyle='#0c3c43';ctx.fillRect(x,y,320,208);ctx.strokeStyle='#cadcd0';ctx.lineWidth=4;ctx.strokeRect(x+9,y+9,302,190)
      ctx.fillStyle='#e7af58';ctx.fillRect(x+12,y+12,296,51);ctx.fillStyle='#122d2e';ctx.font='bold 28px sans-serif';ctx.fillText('FIELD TRIAL  /  '+String(i+1).padStart(2,'0'),x+160,y+39)
      const name=s.name.toUpperCase();let size=37;while(size>19){ctx.font='bold '+size+'px sans-serif';if(ctx.measureText(name).width<288)break;size--}
      ctx.fillStyle='#f9f5e4';ctx.fillText(name,x+160,y+105);ctx.font='bold 24px sans-serif';ctx.fillStyle='#bdcfc5';ctx.fillText('SLOW TO START',x+160,y+164)
    }
  }),ink=new T.MeshBasicMaterial({map:sign,side:T.DoubleSide})
  const signs=trials.sites.map((s,i)=>{
    const g=group(root),p=s.start,side=s.kind==='clean'?-1:1,x=p.x+side*1.5,d=p.d
    g.position.set(x,course.heightAt(x,d),-d);g.add(new T.Mesh(post,solid))
    const rect=new T.PlaneGeometry(1.27,.67),uv=rect.attributes.uv
    for(let j=0;j<uv.count;j++)uv.setXY(j,(i%3*320+uv.getX(j)*320)/1024,1-(Math.floor(i/3)*208+(1-uv.getY(j))*208)/atlasH)
    const plaque=new T.Mesh(rect,ink);plaque.position.set(0,1.52,.046);g.add(plaque);g.visible=false;return g
  })
  let active=null,rails=null
  function clear(){if(rails){rails.geometry.dispose();rails.removeFromParent();rails=null}}
  function change(site){
    clear();active=site;if(!site)return
    const b=new Parts(),addGate=(p,half,color,end=false)=>{
      const w=Math.max(1.2,half)*Math.hypot(1,p.slope||0),z=-p.d
      for(const k of [-1,1]){const x=p.x+k*w,h=course.heightAt(x,p.d)
        b.bar(0x334642,.08,[x,h-.05,z],[x,h+2.05,z],.058,6);b.block(color,x-k*.26,h+1.73,z,.52,.44,.045);b.block(0xf3eee0,x-k*.26,h+1.75,z+.027,.43,.055,.01)
        if(end)b.block(0xffd75c,x-k*.26,h+1.63,z+.027,.43,.053,.01)
      }}
    for(const [i,p] of site.gates.entries())if(Math.abs(p.d-site.end.d)>1){
      const k=site.kind,sw=Math.hypot(1,p.slope||0)
      if(k==='flakes'||k==='powder'||k==='scenic'||k==='messenger'){
        const col=k==='flakes'?0x70cee2:k==='powder'?0xdb9f48:k==='scenic'?0x418776:i>=3?0x377cab:0xdb933e
        const h=course.heightAt(p.x,p.d),z=-p.d
        b.bar(0x594b39,.045,[p.x,h-.10,z],[p.x,h+1.06,z],.042,6)
        if(k==='flakes'){
          for(let j=0;j<3;j++)b.block(col,p.x,h+1.24,z,.08,.76,.06,0,0,0,Math.PI*j/3)
        }else if(k==='powder')b.block(col,p.x+.17,h+.92,z,.35,.22,.04)
        else if(k==='messenger')b.block(col,p.x,h+1.08,z,.65,.48,.32)
        else b.oval(col,p.x,h+1.15,z,.31,.27,.18,0,0,0,8)
      }else if(k==='parking'||k==='crew'){
        for(const side of [-1,1])for(const dd of [-4.5,4.5]){
          const d=p.d+dd,x=p.x+dd*p.slope+side*p.half*sw,h=course.heightAt(x,d)
          b.block(0xad7131,x,h+.4,-d,.14,.86,.14);b.block(0xf8df7c,x,h+.73,-d,.2,.2,.2)
        }
        if(k==='crew')addGate(p,1,0x399c8d)
      }else addGate(p,p.half,k==='gentle'?0x418776:i%2?0x2f699a:0xb14540)
    }
    if(site.waymarks)addFieldWaymarks(b,course,site.waymarks)
    addGate(site.end,site.gates.find(p=>Math.abs(p.d-site.end.d)<1)?.half??6,0xd19a36,true)
    rails=b.mesh(root,solid);rails.castShadow=false;rails.name=(course.map?.name||'Tarnholt')+' trial gates'
  }
  let next=-1,px=NaN,pd=NaN
  function update(r,force=false){
    const s=trials.mode==='running'||trials.mode==='armed'?trials.site:null;if(s!==active)change(s)
    if(!force&&r.time<next&&Math.hypot(r.x-px,r.d-pd)<18)return
    next=r.time+.25;px=r.x;pd=r.d;const reach=world.quality==='eco'?155:290
    signs.forEach((g,i)=>{g.visible=dist(r,trials.sites[i].start)<reach})
  }
  return {update,dispose:()=>{clear();disposeTree(root)},root}
}
