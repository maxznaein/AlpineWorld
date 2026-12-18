import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {canvasTexture,put,TAU} from './mesh.js'
import {levelOn} from './identity.js'
// What tells a rider which run they are on: an arch over the start, poles in
// the run's colour with a numbered plate about every 100 m, and a title card
// on screen as the run begins. Everything in 3D is one mesh and one texture
// per course (an atlas painted on a canvas), disposed with the scenery.

// European marking: the pole itself carries the grade (identity.js levelOn,
// measured on the course being ridden, its mode and Studio tuning included;
// the Snow park is signed as a park), and looking downhill the right-hand
// pole has an orange top. Itineraries are yellow-orange with a black top, so
// the two edges still read apart.
export const paint=['#1f5fd1','#d42a22','#16181c','#e8a417','#1e8f4d']
const grade=c=>levelOn(c)
export const poleColor=c=>grade(c).paint
export const poleTop=c=>grade(c).itinerary?'#16181c':'#ff451c'
const navy='#0d2c4f',wood='#6c4232',iron='#3a4a5a',slate='#495967',snow='#edf3ff',white='#f4f7fb'
// The start arch stands this far down the run, its posts outside the band a
// rider can reach (half + 3.45 m, physics.js), so nothing there needs a collider.
export const archAt=12
const reach=(c,d)=>c.half(d)+3.45
export function arch(c){
  const d=archAt,x=c.center(d),w=reach(c,d)+.65,g=c.heightAt(x,d)
  const posts=[-1,1].map(s=>{const px=x+s*w;return {x:px,d,r:.3,y:c.heightAt(px,d)}})
  // The beam is level: high enough over the piste and over either post's ground.
  const top=Math.max(g+5.7,...posts.map(p=>p.y+3.2))
  const bw=Math.min(8.4,2*w-3.4),bh=bw/4
  return {d,x,w,g,posts,top,banner:{w:bw,h:bh,y:g+3.5+bh/2}}
}
// Anything placed where a rider can reach is a solid for the collision code
// (solids.js). The arch posts stand clear, so this is empty unless a tuned
// course pulls the piste out to them.
export function solidsOf(c){
  const a=arch(c)
  return a.posts.filter(p=>Math.abs(p.x-c.center(p.d))-p.r<=reach(c,p.d)).map(p=>({x:p.x,d:p.d,r:p.r,h:a.top-p.y,kind:'sign'}))
}
// Number plates on the right-hand edge pole (scenery.js fencing: a pole every
// 18 m from d=-24) nearest past each hundred metres, with the distance left.
export function plates(c){
  const out=[]
  for(let n=1;n*100<c.length-15&&out.length<slots;n++){
    const d=-24+18*Math.ceil((n*100+24)/18)
    if(d>c.length-15)break
    const x=c.center(d)+c.half(d)-.38
    out.push({d,x,y:c.heightAt(x,d),left:c.length-d})
  }
  return out
}
// Atlas: the banner across the top half, plate tiles (15 x 2) below, and a
// white and a navy swatch at the right for the plain-coloured parts.
const W=1024,H=512,tile=[64,128],slots=30
const swatch={white:[992,320],navy:[992,448]}
function painting(c,list){
  return (ctx)=>{
    const col=poleColor(c),name=c.name.toUpperCase(),dark=grade(c).itinerary?'#16181c':white
    ctx.fillStyle=white;ctx.fillRect(960,256,64,128)
    ctx.fillStyle=navy;ctx.fillRect(960,384,64,128);ctx.fillRect(0,0,W,256)
    // The banner, as the trail board at the start but wider.
    ctx.strokeStyle=white;ctx.lineWidth=10;ctx.strokeRect(10,10,W-20,236)
    ctx.fillStyle=col;ctx.fillRect(10,212,W-20,24)
    ctx.beginPath();ctx.arc(128,112,78,0,TAU);ctx.fill()
    ctx.lineWidth=8;ctx.stroke()
    ctx.fillStyle=dark;ctx.textAlign='center';ctx.font='bold 96px sans-serif'
    ctx.fillText(String(c.route+1),128,145)
    ctx.fillStyle=white;ctx.textAlign='left';ctx.font='bold 88px sans-serif'
    ctx.fillText(name,236,118,760)
    ctx.font='600 40px sans-serif';ctx.fillStyle='#bcd2ea'
    ctx.fillText(`${c.m.name.toUpperCase()} · ${grade(c).label.toUpperCase()}`,238,180,760)
    // Plates: the run's colour, its number, and how far is left.
    list.forEach((p,i)=>{
      const x=(i%15)*tile[0],y=256+Math.floor(i/15)*tile[1]
      ctx.fillStyle=col;ctx.fillRect(x,y,tile[0],tile[1])
      ctx.strokeStyle=white;ctx.lineWidth=4;ctx.strokeRect(x+3,y+3,tile[0]-6,tile[1]-6)
      ctx.fillStyle=dark;ctx.textAlign='center';ctx.font='bold 50px sans-serif'
      ctx.fillText(String(c.route+1),x+32,y+62)
      ctx.font='bold 17px sans-serif'
      ctx.fillText((p.left/1000).toFixed(1)+' km',x+32,y+104,56)
    })
  }
}
// One piece of the mesh: a geometry tinted `color`, its UVs squeezed into the
// atlas rectangle [x0,y0,x1,y1] (canvas pixels) or onto one swatch point.
function piece(list,g,color,rect,x,y,z,ry=0,rz=0){
  if(rz)g.rotateZ(rz)
  if(ry)g.rotateY(ry)
  g.translate(x,y,z)
  const uv=g.attributes.uv,[x0,y0,x1,y1]=rect.length===2?[...rect,...rect]:rect
  for(let i=0;i<uv.count;i++)uv.setXY(i,(x0+uv.getX(i)*(x1-x0))/W,1-(y1+uv.getY(i)*(y0-y1))/H)
  const tint=new T.Color(color),a=new Float32Array(uv.count*3)
  for(let i=0;i<a.length;i+=3)tint.toArray(a,i)
  g.setAttribute('color',new T.BufferAttribute(a,3))
  list.push(g)
}
const box=(w,h,d)=>new T.BoxGeometry(w,h,d)
function archParts(list,c){
  const a=arch(c),z=-a.d,{x,w,top,banner:b}=a,col=poleColor(c)
  for(const p of a.posts){
    const s=Math.sign(p.x-x),h=top+.55-(p.y-.6)
    // Timber post on a stone footing, snow on its cap, a knee brace under the beam.
    piece(list,box(.6,h,.6),wood,swatch.white,p.x,p.y-.6+h/2,z)
    piece(list,box(1.1,.7,1.1),slate,swatch.white,p.x,p.y-.05,z)
    piece(list,box(.66,.14,.66),snow,swatch.white,p.x,top+.62,z)
    piece(list,box(.62,.5,.62),col,swatch.white,p.x,top-1.4,z)
    const k=box(.18,2.4,.18)
    piece(list,k,wood,swatch.white,p.x-s*.85,top-.85,z,0,s*.785)
  }
  // A steel box truss across: four chords, then posts and diagonals per bay.
  const span=2*w,n=Math.max(8,Math.round(span/1.6)),bay=span/n
  for(const [dy,dz] of [[0,.3],[0,-.3],[.72,.3],[.72,-.3]])piece(list,box(span,.1,.1),iron,swatch.white,x,top+dy,z+dz)
  const diag=Math.hypot(bay,.72),lean=Math.atan2(.72,bay)
  for(let i=0;i<=n;i++){
    const u=x-w+i*bay
    for(const dz of [.3,-.3]){
      piece(list,box(.07,.72,.07),iron,swatch.white,u,top+.36,z+dz)
      if(i<n)piece(list,box(diag,.06,.06),iron,swatch.white,u+bay/2,top+.36,z+dz,0,(i%2?1:-1)*lean)
    }
    // Pennants in the run's colour and white under the bottom chord.
    if(i<n&&Math.abs(u+bay/2-x)>b.w/2+.4)piece(list,box(.42,.62,.02),i%2?white:col,swatch.white,u+bay/2,top-.33,z+.3)
  }
  // The banner hangs from the beam on two rods, the board navy on every face
  // but the one turned up the hill.
  for(const s of [-1,1])piece(list,box(.05,top-b.y,.05),iron,swatch.white,x+s*b.w*.4,(top+b.y)/2,z)
  piece(list,box(b.w+.2,b.h+.2,.12),navy,swatch.navy,x,b.y,z)
  piece(list,new T.PlaneGeometry(b.w,b.h),white,[0,0,W,256],x,b.y,z+.062)
}
function plateParts(list,c,spots){
  spots.forEach((p,i)=>{
    const u=(i%15)*tile[0],v=256+Math.floor(i/15)*tile[1]
    // Larger than life so it reads at speed, turned a little toward the piste.
    piece(list,new T.PlaneGeometry(.3,.6),white,[u,v,u+tile[0],v+tile[1]],p.x-.06,p.y+1.0,-p.d+.07,-.35)
  })
}
export class Signage{
  constructor(parent,c){
    const spots=plates(c),list=[]
    archParts(list,c)
    plateParts(list,c,spots)
    const geo=mergeGeometries(list,false)
    for(const g of list)g.dispose()
    this.map=canvasTexture(W,H,painting(c,spots))
    this.mesh=put(parent,geo,new T.MeshLambertMaterial({map:this.map,vertexColors:true}))
    this.plates=spots
    this.arch=arch(c)
  }
  dispose(){this.mesh.geometry.dispose();this.mesh.material.dispose();this.map.dispose();this.mesh.removeFromParent()}
}
// The title card that opens a run: number, name, grade colour and mountain.
// It is drawn for the eye only (CSS plays it in and out, still when calm);
// screen readers hear the same through #notify, which is role=status.
// Where the course is graded apart from the run's own colour, it says why.
export const cardText=c=>`Run ${c.route+1}, ${c.name}. ${c.m.name}, ${grade(c).label}.${grade(c).note?' '+grade(c).note+'.':''}`
export function runCard(c,prefs={}){
  return `<div class="run-card${prefs.calm?' calm':''}" aria-hidden="true" style="--paint:${grade(c).color}${grade(c).itinerary?';--ink:#152035':''}"><b>${c.route+1}</b><p><strong>${c.name}</strong><small>${c.m.name} · ${grade(c).label}</small>${grade(c).note?`<small>${grade(c).note}</small>`:''}</p></div>`
}
// Called once the HUD is up: the run is announced without showing a toast.
// A moment later, so the live region is in place before its text changes.
export function announce(el,c,wait=400){
  const say=()=>{if(el?.isConnected!==false)el?.insertAdjacentHTML('afterbegin',`<span class="run-said">${cardText(c)} </span>`)}
  if(wait)setTimeout(say,wait);else say()
}
