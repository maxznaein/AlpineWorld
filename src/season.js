// Optional render-only base-hut decorations. A host supplies surveyed
// world-space sites and its local-calendar date; there is no game clock,
// forecast, persistence, menu, collision, light or shadow integration here.
import * as T from 'three'
import {Parts,loft,TAU} from './mesh.js'

const {sin,cos,PI,sqrt,max,min}=Math
const MAX_SITES=4
const blank=Object.freeze({theme:null,sites:0,draws:0,triangles:0})
const bright=['#ffe4ac','#ffecce','#fbcf8c','#ee9f65','#fff1c5','#ffc99b']
const pine=['#234336','#315743','#395e46','#1d392e','#42644c']
const squash=['#dd6b22','#c35018','#ed7a24','#b94616','#e47f29']
const timber='#544033',band='#303638',wire='#35342d'

// Beside the first and the last chalet of a run, on the side the riders come from, never within 2 m of the piste.
// `homes` as scenery.js notes them: {kind,x,y,d,scale,yaw}.
export function seasonSites(course,homes,ground){
  const free=[]
  for(const h of homes){
    if(h.kind!=='chalet')continue
    const co=cos(h.yaw),si=sin(h.yaw),k=h.scale,at=(u,v)=>[h.x+k*(u*co+v*si),-h.d+k*(v*co-u*si)]
    const [x,z]=at(1.73,4.69),[ex,ez]=at(3.70,0)
    if(Math.abs(x-course.center(-z))-course.half(-z)<2)continue
    free.push({d:h.d,ground:[x,min(...[-.28,.28].flatMap(i=>[-.28,.28].map(j=>ground(x+i,z+j)))),z],yaw:h.yaw,eave:{center:[ex,h.y+3.27*k,ez],width:5.45*k,yaw:h.yaw-PI/2}})
  }
  free.sort((a,b)=>a.d-b.d)
  return free.length>1?[free[0],free.at(-1)]:free
}

// Browser-local wall calendar, deliberately independent of the forecast.
// Boundaries are midnight (inclusive): Oct 24–31 and Dec 1–31.
export function seasonKey(date){
  if(!(date instanceof Date)||!Number.isFinite(date.getTime()))return null
  const month=date.getMonth(),day=date.getDate()
  return month===11?'christmas':month===9&&day>=24?'halloween':null
}

const point=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)?a.slice():null
const angle=a=>Number.isFinite(a)?a%TAU:0
function siteOf(s){
  const ground=point(s?.ground),p=point(s?.eave?.center),w=s?.eave?.width
  const eave=p&&Number.isFinite(w)&&w>=.7?{center:p,width:min(7,w),yaw:angle(s.eave.yaw)}:null
  return ground||eave?{ground,yaw:angle(s?.yaw),eave}:null
}
function place([x,y,z],yaw,u,v,w){
  return [x+u*cos(yaw)+w*sin(yaw),y+v,z-u*sin(yaw)+w*cos(yaw)]
}

function plant(parts,glow,origin,yaw,detail){
  const [x,y,z]=origin
  // The planter has a small buried edge so it stands into the surveyed
  // surface instead of floating. It has no collider or ground shadow.
  parts.add(new T.CylinderGeometry(.24,.282,.29,9),timber,x,y+.055,z)
  parts.add(new T.CylinderGeometry(.255,.259,.047,9),band,x,y+.141,z)
  parts.add(new T.CylinderGeometry(.061,.087,.66,7),'#604432',x,y+.44,z)
  // Many thin whorls of pointed twigs, each a little out of step with the last: the wild spruces round it are drawn by the needle.
  const rows=detail?13:8,teeth=detail?11:7,faces=teeth*2
  const tiers=Array.from({length:rows},(_,i)=>{const q=i/(rows-1);return [.28+1.42*q,(.80-.66*q)*(.93+.09*sin(i*2.4)),.50-.17*q]})
  for(let i=0;i<tiers.length;i++){
    const [base,r,span]=tiers[i],spin=yaw+i*1.87,tips=[]
    // Each whorl has long, low twig tips and recessed air pockets.
    // The soft branch colour runs through those existing faceted rows.
    const line=[[base+.03,r*.32,r*.32],[base+.127,r,r*.95],[base+span*.47,r*.58,r*.57],
      [base+span*.79,r*.24,r*.25],[base+span,r*.034,r*.042]]
    const shape=loft(line,faces,(v,row,t)=>{
      const tooth=.5+.5*cos(t*teeth)
      const reach=.50+.48*tooth+.044*sin(t*3+i*2.7)+.048*cos(t*5-i)
      const rim=row===1?1:row===2?.65:.14,perturb=1+(reach-1)*rim
      const dx=.022*sin(i*2.3)*(v.y-.1),dz=.023*cos(i*1.75)*v.y
      const out=new T.Vector3(perturb*v.x+dx,v.y+(.03*sin(t*3+i)-.085*tooth)*rim,perturb*v.z+dz)
      if(row===1)tips.push(out)
      return out
    })
    const geometry=shape.attributes.position,c=new T.Color(pine[i%pine.length]),colors=new Float32Array(geometry.count*3)
    for(let j=0;j<geometry.count;j++){
      const a=TAU*j/faces,light=.62+.34*(j%2?0:1)+.18*sin(a*3+i*.8)+.14*cos(a*.8-i*.34)+.16*(geometry.getY(j)-base)/span
      colors[j*3]=c.r*light;colors[j*3+1]=c.g*light;colors[j*3+2]=c.b*light
    }
    // Coloured once it hangs: a form added with its own colours is one that stands on the snow (standing.test.js).
    parts.add(shape,pine[0],x,y,z,0,spin)
    shape.setAttribute('color',new T.BufferAttribute(colors,3))
    const n=detail?3:2
    for(let j=0;j<n;j++){
      const v=tips[(i*4+2*Math.floor(teeth*j/n))%tips.length]
      const [X,Y,Z]=place(origin,spin,v.x*1.015,v.y+.014,v.z*1.015)
      const hue=bright[(j+i*3)%bright.length],size=.025+((i+j*11)%5)*.0032
      glow.add(new T.OctahedronGeometry(size,0),hue,X,Y,Z,0,spin)
    }
  }
  glow.add(new T.OctahedronGeometry(.087,0).scale(.79,1,.71),'#ffd696',x,y+2.035,z,0,yaw)
}

function stringLights(parts,glow,{center,width,yaw},detail){
  const n=max(3,Math.round(width/(detail?.32:.46))),hz=t=>-.024-.122*sin(t*PI)
  const path=t=>place(center,yaw,width*(t-.5),hz(t),.025)
  for(let j=0;j<5;j++)parts.bar(wire,.012,path(j/5),path((j+1)/5),.012,5)
  for(let i=0;i<=n;i++){
    const [x,y,z]=path(i/n)
    const warm=bright[(i*5+(i%3))%bright.length],size=i%4===2?.046:.039
    glow.add(new T.OctahedronGeometry(size,0).scale(.72,1,.72),warm,x,y-.046,z,0,yaw)
  }
}

function pumpkin(parts,glow,origin,yaw,r,height,detail,face,hue){
  const [x,y,z]=origin
  const line=[[0,r*.39,r*.39],[height*.11,r*.70,r*.70],[height*.30,r*.96,r*.96],
    [height*.54,r,r],[height*.75,r*.94,r*.94],[height*.91,r*.71,r*.71],[height,r*.35,r*.35]]
  const shape=loft(line,detail?24:16,(v,row,t)=>{
    const rib=.94+.063*cos(t*8)
    return new T.Vector3(v.x*rib,v.y+.013*sin(t*3+row)*sin(row*PI/6),v.z*rib)
  })
  const p=shape.attributes.position,c=new T.Color(hue),col=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++){
    const t=Math.atan2(p.getZ(i),p.getX(i))
    const light=.80+.145*cos(t*8)+.11*p.getY(i)/height
    col[i*3]=c.r*light;col[i*3+1]=c.g*light;col[i*3+2]=c.b*light
  }
  shape.setAttribute('color',new T.BufferAttribute(col,3))
  parts.add(shape,null,x,y-.021,z,0,yaw)
  parts.add(new T.CylinderGeometry(.022,.053,height*.28,5), '#62582f',x+.024,y+height*1.06,z-.023,.26,yaw,-.36)
  if(!face)return
  const panel=(pairs,hue,lift=0)=>{
    const vertices=pairs.flatMap(([u,v])=>place(origin,yaw,u*r,v*height-.021,lift+.022+r*.99*sqrt(max(.1,1-u*u*.85-(v-.52)**2*.82))))
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    // The carved shapes are recessed-color inserts on the front, not a
    // light, decal texture, or a solid around the pumpkin.
    glow.add(g,hue)
  }
  for(const s of [-1,1]){
    const outer=[[.14*s,.61],[.51*s,.61],[.37*s,.79]]
    const inner=[[.19*s,.634],[.46*s,.634],[.36*s,.762]]
    if(s<0){outer.reverse();inner.reverse()}
    panel(outer,'#372219');panel(inner,'#ffac50',.009)
  }
  panel([[-.57,.446],[-.31,.28],[0,.32],[-.57,.446],[0,.32],[-.06,.38],
    [0,.32],[.39,.305],[.53,.463],[0,.32],[.53,.463],[.16,.383]],'#44251a')
  panel([[-.49,.418],[-.30,.307],[.02,.349],[-.49,.418],[.02,.349],[-.05,.375],
    [.03,.349],[.36,.334],[.46,.421],[.03,.349],[.46,.421],[.15,.376]], '#ff9643',.009)
}

function spooky(parts,glow,origin,yaw,detail){
  // Two small pumpkins on the supplied apron, behind the nearest piste
  // edge. No dummy skier, scare animation, or placement in a run.
  const a=place(origin,yaw,-.29,0,-.06),b=place(origin,yaw,.36,-.032,.11)
  pumpkin(parts,glow,a,yaw+.08,.322,.415,detail,true,squash[0])
  pumpkin(parts,glow,b,yaw-.32,.235,.255,detail,false,squash[4])
}

export class SeasonDecor{
  constructor(parent){
    this.parent=parent
    this.root=null
    this.key=''
    this.status=blank
  }
  update({enabled=false,date,quality='medium',sites=[]}={}){
    const theme=this.parent&&enabled===true?seasonKey(date):null
    if(!theme){this.clear();return this.status}
    const safe=[]
    if(Array.isArray(sites))for(let i=0;i<min(MAX_SITES,sites.length);i++){
      const s=siteOf(sites[i])
      if(s&&(s.ground||theme==='christmas'))safe.push(s)
    }
    if(!safe.length){this.clear();return this.status}
    const detail=quality==='high'||quality==='ultra'
    const key=JSON.stringify([theme,detail,safe])
    if(this.key===key)return this.status

    this.clear()
    const parts=new Parts(),glow=new Parts()
    for(const s of safe){
      if(theme==='christmas'){
        if(s.ground)plant(parts,glow,s.ground,s.yaw,detail)
        if(s.eave)stringLights(parts,glow,s.eave,detail)
      }else if(s.ground)spooky(parts,glow,s.ground,s.yaw,detail)
    }
    const root=new T.Group()
    root.name='Seasonal base-hut decorations'
    let triangles=0
    for(const [batch,Material,name] of [[parts,T.MeshLambertMaterial,'Seasonal solids'],[glow,T.MeshBasicMaterial,'Seasonal glow accents']]){
      if(!batch.parts.length)continue
      const geo=batch.geo(),material=new Material({vertexColors:true})
      const mesh=new T.Mesh(geo,material)
      mesh.name=name;mesh.castShadow=false;mesh.receiveShadow=false
      root.add(mesh);triangles+=geo.index.count/3
    }
    this.parent.add(root)
    this.root=root
    this.key=key
    return this.status=Object.freeze({theme,sites:safe.length,draws:root.children.length,triangles})
  }
  clear(){
    if(this.root){
      for(const m of this.root.children){m.geometry.dispose();m.material.dispose()}
      this.root.clear()
      this.root.removeFromParent()
    }
    this.root=null
    this.key=''
    this.status=blank
  }
  dispose(){this.clear();this.parent=null}
}
