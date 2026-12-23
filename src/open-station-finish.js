// Open mountains only. Furnish the EXISTING station/hut, not the ski lane.
// The far replacement occupies the stock LOD slot; the close kit is one batch.
import * as T from 'three'
import {Parts} from './mesh.js'
import {trimBox} from './chairlift-finish.js'
import {operatorHut,covers} from './chairlift.js'

const metal='#747f83',iron='#343e40',snow='#e3edf2',wood='#715744',glass='#536c76'
const cut=(b,c,x,y,z,w,h,d,k)=>b.add(trimBox(w,h,d,k),c,x,y,z)
function roof(b,x,y,z,s){
  // Two pitches, an off-centre ridge and a snow lip over the lee eave.
  const wing=(a,e,h0,h1)=>{
    const dx=(e-a)*s,dy=(h1-h0)*s,Y=y+(h0+h1)*s/2,A=Math.atan2(dy,dx),X=x+(e+a)*s/2
    b.block(iron,X,Y,z,Math.hypot(dx,dy),.09*s,2.68*s,0,0,0,A)
     .block(snow,X,Y+.10*s,z+.035*s,Math.hypot(dx,dy)+.05*s,.15*s,2.73*s,0,0,0,A)
  }
  // Sleeve the whole old snow cap. Leaving its white rim visible below the gable reads as a second roof.
  b.block(wood,x,y+2.268*s,z,2.603*s,.386*s,2.60*s)
   .block(iron,x,y+2.11*s,z,2.615*s,.042*s,2.615*s)
  wing(-1.3,-.30,2.48,3.04);wing(-.30,1.36,3.04,2.43)
  for(const f of [-1,1]){
    const p=[x-1.27*s,y+2.44*s,z+f*1.303*s,x+1.31*s,y+2.40*s,z+f*1.303*s,x-.30*s,y+3.03*s,z+f*1.303*s]
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(p,3)).setIndex(f>0?[0,1,2]:[2,1,0])
    b.add(g,wood); b.block(iron,x-.30*s,y+2.7*s,z+f*1.314*s,.43*s,.20*s,.025*s)
  }
}
function hood(b,x,y,z,close){
  // Raised motor cooling louvre breaks the flat skyline, above the chair grips.
  cut(b,iron,x,y+2.46,z,1.34,.46,1.85,.18)
  cut(b,snow,x-.04,y+2.72,z,1.48,.15,2.01,.19)
  if(close)for(const f of [-1,1])for(let j=0;j<3;j++)b.block(metal,x,y+2.32+.085*j,z+f*.93,1.01,.025,.045)
}
function desk(b,x,y,z,ground,s,hut,openSide=0){
  // Staff side of the wall; panels and tools stay alongside the existing solid.
  const f=hut?1:-1,wall=z+f*(hut ? .96*s : .819),Y=hut?y:y+.14
  const bx=(u,v,w,W,H,D,col)=>b.block(col,x+u*s,Y+v*s,wall+f*w*s,W*s,H*s,D*s)
  bx(-.34,.89,.05,.47,.39,.11,'#48575a');bx(-.34,.94,.115,.37,.17,.025,'#223438')
  bx(-.40,.95,.14,.14,.09,.015,'#85ab96');bx(-.25,.94,.14,.055,.06,.018,'#d7bd70')
  bx(-.34,.76,.13,.17,.13,.035,'#d9a92e')
  b.add(new T.CylinderGeometry(.071*s,.057*s,.075*s,10).rotateX(f*Math.PI/2),'#b93729',x-.34*s,Y+.76*s,wall+f*.17*s)
  bx(.46,1.24,.045,.12,.56,.055,'#e4dcbb');bx(.44,1.22,.08,.015,.43,.014,'#55382f')
  bx(.44,1.14,.09,.016,.23,.012,'#bd4130')
  for(let j=0;j<8;j++)bx(.482,1.045+j*.054,.081,j%2?.026:.044,.009,.011,iron)
  // Rolled lip and pressed ribs in a slightly dished shovel blade, not a cube.
  const X=x+.74*s,Z=wall+f*.1*s,F=ground(X,Z+f*.2*s),blade=new T.BufferGeometry()
  const p=[-.145,.04,.22,.145,.04,.22,-.16,.29,.19,.16,.29,.19,-.09,.28,.12,.09,.28,.12]
  for(let i=0;i<p.length;i+=3){p[i]=X+p[i]*s;p[i+1]=F+p[i+1]*s;p[i+2]=Z+f*p[i+2]*s}
  const ix=[0,1,4,4,1,5,0,4,2,5,1,3];blade.setAttribute('position',new T.Float32BufferAttribute(p,3)).setIndex(f>0?ix:ix.reverse());b.add(blade,metal)
  const a=[X,F+.24*s,Z+f*.15*s],e=[X-.12*s,F+.99*s,Z]
  b.bar('#ac8b64',.022*s,a,e,.022*s,7)
  for(const off of [-.065,.065])b.bar(iron,.013*s,e,[e[0]+off*s,e[1]+.095*s,e[2]],.013*s,6)
  b.block(iron,e[0],e[1]+.096*s,e[2],.16*s,.036*s,.032*s)
  // A settled mat follows all four corners of the actual snow rather than floating on a slope.
  const quad=(col,u0,u1,v0,v1,h)=>{
    const pp=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]].flatMap(([u,v])=>{const X=openSide?x+openSide*(.98+v)*s:x+u*s,Z=openSide?z+u*s:wall+f*v*s;return [X,ground(X,Z)+h,Z]})
    b.add(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pp,3)).setIndex((openSide?openSide<0:f>0)?[0,2,1,0,3,2]:[0,1,2,0,2,3]),col)
  }
  quad('#343b39',-.64,.26,.05,.55,.037)
  for(let j=0;j<5;j++)quad(j===2?'#746d62':'#555750',-.58+(j%2)*.06,.18-j*.011,.10+j*.083,.12+j*.083,.041)
  if(!hut){const Z=wall-f*.17*s;b.oval('#cedde5',x-.56*s,ground(x-.56*s,Z)+.015,Z,.36*s,.11*s,.53*s,0,0,0,8)}
}
function buildStation(q,c,mode){
  const b=new Parts(),l=q.l,chair=l.kind==='chair',top=Math.abs(q.d-l.d0)<1,x=l.x(q.d),z=-q.d,
    ground=(X,Z)=>c.heightAt(X,-Z),y=ground(x,z),node=chair&&(top?l.view.track.nodes[0]:l.view.track.nodes.at(-1)),paint=covers[c.m.id]||'#186680',
    hut=chair?(top?null:operatorHut(l.view.course,node)):{x:x-2.6,y:y+.02,d:q.d},s=chair?1:1.10
  if(chair){
    if(mode==='far'){
      // Legs underneath a chamfered drive housing: the returning chair passes below.
      cut(b,'#899598',x,y+.38,z,1.64,1.65,1.61,.13)
      for(const a of [-.40,.40])b.bar(metal,.16,[x+a,y+.8,z-.23],[x+a,node.y-.2,z+.25],.13,5)
      cut(b,iron,x,node.y+.31,z,6.46,.25,6.08,.54)
      cut(b,paint,x,node.y+.91,z,6.83,1.15,6.36,.58)
      cut(b,'#93a5ae',x,node.y+1.55,z,6.40,.29,5.99,.65)
      cut(b,snow,x,node.y+1.93,z,5.82,.57,5.45,.77)
      for(const f of [-1,1])b.block(glass,x,node.y+1.04,z+f*3.182,3.08,.5,.025)
    }
    hood(b,x,node.y,z,mode==='close')
    if(mode==='close'&&top)desk(b,x,y,z,ground,.83,false)
  }
  if(hut){
    const X=hut.x,Y=hut.y,Z=-hut.d
    if(mode==='far'){
      b.block(wood,X,Y+.98*s,Z,1.92*s,2.62*s,1.92*s)
      for(const f of [-1,1]){
        b.block(glass,X,Y+1.48*s,Z+f*.965*s,1.61*s,.87*s,.025*s)
         .block(glass,X+f*.965*s,Y+1.48*s,Z,.025*s,.87*s,1.61*s)
      }
    }
    roof(b,X,Y,Z,s)
    if(mode==='close')desk(b,X,Y,Z,ground,s,true,chair?-1:1)
  }
  return b.geo()
}
// When off, release only the extra forms and put back the untouched v68 meshes.
export function stationFinish(lifts,on){
  if(!on){
    if(!lifts.crewFinish)return
    for(const q of lifts.crewFinish){
      q.m.geometry=q.stock
      q.overlay?.removeFromParent()
      for(const g of Object.values(q.forms))g.dispose()
      delete q.stock;delete q.forms;delete q.overlay
    }
    lifts.crewFinish=null
    return
  }
  const {course:c}=lifts,entries=lifts.crewFinish??=lifts.stops.filter(q=>q.l.kind!=='gondola')
  for(const q of entries){
    if(!q.forms){q.stock=q.m.geometry;q.forms={}}
    const d=Math.hypot(c.at.x-q.l.x(q.d),c.at.d-q.d),band=d<48?'close':'mid'
    if(q.m.visible){
      q.m.geometry=q.forms.far??=buildStation(q,c,'far')
      if(q.overlay)q.overlay.visible=false
    }else if(d<490){
      const g=q.forms[band]??=buildStation(q,c,band)
      if(!q.overlay){q.overlay=new T.Mesh(g,lifts.plain);lifts.root.add(q.overlay)}
      q.overlay.geometry=g;q.overlay.visible=true
    }else if(q.overlay)q.overlay.visible=false
  }
}
