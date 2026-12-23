// Hair and body shape for the player, beside the colours in rider.js. Choice 0 is the figure as it always was, and it is
// never written down: a save from before has none of these keys and loads as it did.
import * as T from 'three'
import {Parts,loft,PI} from './mesh.js'
import {ease,locks,strandAt} from './cabin-clothing.js'
import {smooth} from './trails.js'

// [name, swatch], as rider.js `colors`, so the editor draws them the same way.
export const choices={
  hair:[['Under the helmet','#8d949c'],['Ponytail','#b98a55'],['Long','#7a4a2a'],['Two plaits','#c9a36a']],
  hairColour:[['Dark brown','#3a2318'],['Black','#15110f'],['Chestnut','#6b3a1e'],['Blonde','#c79a55'],['Red','#9a4320'],['Grey','#9b9a97']],
  build:[['Regular','#8d949c'],['Slim','#a9b4be'],['Athletic','#76828e'],['Curvy','#94818b'],['Broad','#66707a']]
}
export const names={hair:'Hair',hairColour:'Hair colour',build:'Body shape'}
// The valid choices of a saved look, added to `look`.
export function pick(look,saved){
  for(const k in choices){const i=saved?.[k];if(Number.isInteger(i)&&i>0&&choices[k][i])look[k]=i}
  return look
}
// Girth: legs, arms, shoulders, waist, hips and how deep the chest is; bust in metres.
const shapes=[null,
  {legs:.9,arms:.9,shoulders:.94,waist:.9,hips:.92,deep:.9,bust:0},
  {legs:1.04,arms:1.08,shoulders:1.06,waist:.95,hips:.98,deep:1.02,bust:0},
  {legs:1.03,arms:.92,shoulders:.93,waist:.92,hips:1.07,deep:.98,bust:.022},
  {legs:1.12,arms:1.12,shoulders:1.06,waist:1.17,hips:1.1,deep:1.16,bust:0}]
// Give the drawn figure (rider.js build()) another body. Every vertex is still in the frame of its bone, where a limb and
// the spine run straight up through the origin, so its girth is a scale about that line and every joint stays where it was.
export function reshape(g,ids,build=0){
  const s=shapes[build]
  if(!s)return g
  const p=g.attributes.position,bone=g.attributes.skinIndex,legs=new Set(ids.leg.flat()),arms=new Set(ids.arm.flat())
  for(let i=0;i<p.count;i++){
    const b=bone.getX(i),x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(legs.has(b)||arms.has(b)){const k=legs.has(b)?s.legs:s.arms;p.setXYZ(i,x*k,y,z*k)}
    else if(b===ids.body){const [wide,deep,bust]=trunk(s,x,y,z);p.setXYZ(i,x*wide,y,z*deep-bust)}
  }
  g.computeBoundingBox();g.computeBoundingSphere()
  return g
}
// Hips below, waist, chest; nothing changes at the neck, nor at the shoulder joints beyond what the sleeve covers.
function trunk(s,x,y,z){
  const up=smooth(.12,.34,y),low=1-smooth(-.06,.12,y),end=1-smooth(.42,.52,y)
  return [1+((s.shoulders-1)*up+(s.hips-1)*low+(s.waist-1)*(1-up-low))*end,1+((s.deep-1)*up+(s.waist-1)*(1-up))*end,
    z<0?s.bust*Math.exp(-(((y-.3)/.075)**2)-((Math.abs(x)-.075)/.07)**2):0]
}
// The same for clothes that lie round all the bones at once (outfit.js): `rest` says where each bone stood, `lean` is how far a
// point moves when the joints bend.
export function girth({position,lean,skinIndex,skinWeight},bones,rest,build=0){
  const s=shapes[build],p=Float32Array.from(position),d=Float32Array.from(lean)
  const limb=s&&bones.map((b,i)=>{
    const k=/^(thigh|knee|shin)/.test(b)?s.legs:/^(upper|elbow|fore)/.test(b)?s.arms:/^(hand|palm|index|middle|ring|little|thumb)/.test(b)?1:0,m=rest[i].elements
    return k&&{k,axis:[m[4],m[5],m[6]],from:[m[12],m[13],m[14]]}
  })
  if(s)for(let i=0;i<p.length;i+=3){
    const at=[p[i],p[i+1],p[i+2]],by=[d[i],d[i+1],d[i+2]],[wide,deep,bust]=trunk(s,...at),to=[0,0,0],go=[0,0,0]
    for(let j=0;j<4;j++){
      const w=skinWeight[i/3*4+j]/255,l=limb[skinIndex[i/3*4+j]]
      if(!w)continue
      if(!l){to[0]+=w*at[0]*wide;to[1]+=w*at[1];to[2]+=w*(at[2]*deep-bust);go[0]+=w*by[0]*wide;go[1]+=w*by[1];go[2]+=w*by[2]*deep;continue}
      const along=at.reduce((n,v,k)=>n+(v-l.from[k])*l.axis[k],0),lift=by.reduce((n,v,k)=>n+v*l.axis[k],0)
      for(let k=0;k<3;k++){to[k]+=w*(l.from[k]+l.axis[k]*along+l.k*(at[k]-l.from[k]-l.axis[k]*along));go[k]+=w*(l.axis[k]*lift+l.k*(by[k]-l.axis[k]*lift))}
    }
    p.set(to,i);d.set(go,i)
  }
  return {position:new T.BufferAttribute(p,3),lean:new T.BufferAttribute(d,3)}
}
// The hair that shows outside the helmet, in the frame of the rider's head (which faces -z), or null; `fine` in single hairs.
export function hairShape(look,fine=!!look.strands){
  const style=look.hair|0
  if(!style)return null
  if(fine)return hairLocks(style)
  const b=new Parts(),base=new T.Color(look.strands||(choices.hairColour[look.hairColour|0]||choices.hairColour[0])[1])
  const lock=(given,n=18)=>{
    const rows=ease(given)
    // Strands: fine grooves down the length and a little light and dark between them.
    const g=loft(rows,n,(v,i,a)=>{const k=1+.07*Math.sin(a*11+i*.16)+.05*Math.sin(a*4-i*.1);v.x=(rows[i][4]||0)+(v.x-(rows[i][4]||0))*k;return v}),c=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<c.length/3;i++){const k=.74+.34*Math.sin(i%n*2.4+Math.floor(i/n)*.09)**2;c[3*i]=base.r*k;c[3*i+1]=base.g*k;c[3*i+2]=base.b*k}
    g.setAttribute('color',new T.BufferAttribute(c,3));b.add(g,null)
  }
  if(style===1){
    lock([[-.37,.006,.006,.2],[-.33,.022,.018,.206],[-.26,.034,.027,.21],[-.18,.036,.03,.204],[-.12,.029,.028,.176],[-.08,.019,.02,.142],[-.05,.03,.03,.1],[-.015,.036,.03,.075]])
    b.add(new T.TorusGeometry(.019,.006,6,12).rotateX(PI/2).translate(0,-.082,.144),'#1c2634')
  }else if(style===2)lock([[-.35,.045,.01,.222],[-.32,.085,.024,.221],[-.25,.108,.036,.216],[-.18,.112,.05,.192],[-.12,.106,.066,.13],[-.07,.094,.066,.066],[-.03,.08,.06,.05]],26)
  else for(const s of [-1,1])for(let i=0;i<7;i++)b.oval(base.clone().multiplyScalar(i%2?.88:1.06),s*(.084+.006*i),-.085-.03*i,.012-.02*i,.0165-.0012*i,.021,.0165-.0012*i,.35,0,(i%2?.4:-.4),7)
  return b.geo()
}
// A tail, a mane or two plaits of the locks a bare head wears (cabin-clothing.js), over a body of hair that lets no light through.
const tails=[null,[[-.020,.034,.028,.078],[-.055,.027,.025,.098],[-.082,.017,.017,.142],[-.12,.026,.025,.176],[-.18,.033,.028,.204],[-.26,.031,.025,.210],[-.37,.012,.010,.200]],
  [[-.03,.078,.056,.050],[-.07,.090,.060,.066],[-.12,.100,.060,.130],[-.18,.106,.044,.192],[-.25,.102,.030,.216],[-.34,.075,.012,.222]]]
function hairLocks(style){
  const b=new Parts(),list=[];let s=style*7919+17;const chance=()=>(s=(s*16807)%2147483647)/2147483647
  const furry=(g,z)=>{ // hairs down a closed shape round z(y)
    const p=g.attributes.position,c=[];g.computeBoundingBox();const {min,max}=g.boundingBox
    for(let i=0;i<p.count;i++)c.push(...strandAt(Math.abs(Math.atan2(p.getX(i),p.getZ(i)-z(p.getY(i))))/PI,.5+.3*(max.y-p.getY(i))/(max.y-min.y),110,.5))
    g.setAttribute('color',new T.Float32BufferAttribute(c,3));b.add(g,null)
  }
  if(style===3)for(const s of [-1,1])for(let i=0;i<7;i++){
    const x=s*(.084+.006*i),z=.012-.02*i,r=.0165-.0012*i,g=new T.SphereGeometry(1,6,5);furry(g,()=>0);b.parts.pop()
    b.add(g.scale(r*1.08,.0225,r*1.08),null,x,-.085-.03*i,z,.35,0,i%2?.4:-.4)
  }
  else{
    const rows=tails[style],core=ease(rows.map(([y,x,z,at])=>[y*.92,x*.90,z*.90,at]),2),up=q=>{let i=1;while(i<rows.length-1&&rows[i][0]>q.y)i++;return new T.Vector3(q.x,0,q.z-smoothAt(rows,q.y)).normalize()}
    const g=loft(core.slice().reverse(),10);furry(g,y=>smoothAt(core,y))
    const m=style===1?30:34
    for(let i=0;i<m;i++){
      const a=style===1?i*2.39996:PI*(-.12+1.24*(i+chance())/m),out=.94+.16*chance(),from=.05*chance(),to=.72+.3*chance(),bow=(chance()-.5)*.5
      const path=[...Array(6)].map((_,j)=>{const t=Math.min(1,mix(from,to,j/5)),k=t*(rows.length-1),q=Math.min(rows.length-2,Math.floor(k)),f=k-q,[y,rx,rz,z]=rows[q].map((n,c)=>mix(n,rows[q+1][c],f*f*(3-2*f)*.5+f*.5));return Object.assign(new T.Vector3(Math.cos(a+bow*t)*rx*out,y,z+Math.sin(a+bow*t)*rz*out),{t:.4+.6*j/5})}) // no thin roots: they are under the helmet
      list.push({path,w:style===1?.012:.023,n:style===1?29:48,tilt:.3,out:up})
    }
    b.add(locks(list,chance),null)
    if(style===1)b.add(new T.TorusGeometry(.0185,.0055,5,10).rotateX(PI/2-.5).translate(0,-.082,.142),'#1c2634')
  }
  return b.geo()
}
const mix=(a,b,t)=>a+(b-a)*t,smoothAt=(rows,y)=>{let i=1;while(i<rows.length-1&&rows[i][0]>y)i++;const [a,b]=[rows[i-1],rows[i]];return mix(a[3],b[3],Math.max(0,Math.min(1,(y-a[0])/(b[0]-a[0]))))}
