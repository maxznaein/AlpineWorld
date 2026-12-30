import {berthGround,shoePlane} from './parking-berth.js'
import {Chairlift} from './chairlift.js'
import * as T from 'three'
import {brokenRocks,rockMaterial,shadeMaterial} from './rock-forms.js'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {vec,group,Parts,put,canvasTexture,disposeTree,PI,TAU} from './mesh.js'
import {random,clamp,mix,smooth} from './trails.js'
import {Forest,plantings} from './forest.js'
import {rocks,rearTerrainSections,sunShade} from './alpine.js'
import {cable,dragLine} from './chairlift.js'
import {people,fixed} from './people.js'
import {keepClear,kept,folkAt,onHill,lend,heed,knock} from './folk.js'
import {body,colliders,reach,shape,contact} from './solids.js'
import {Signage,poleColor,poleTop,solidsOf,arch,propFinish,wearMaterial,weatherPanel,panelFittings,clothClock,swinging,wornPrint} from './signage.js'
import {levelOn} from './identity.js'
import {gondolaClear,gondolaLine,gauge,wheel,mouth,length as gondolaLength} from './gondola.js'
import {liftPlan} from './lift-plan.js'
import {liveries,cabinShell,cabinGlass,cabinPaint,closeGlass,closeTower} from './gondola-view.js'
import {craftedWheels,wheelBatch} from './chairlift-finish.js'
import {latticed} from './winter-buildings.js'
import {expansionLiveries} from './expansion-details.js'
import {hutDesigns,drawLandmark,landmarkGeometry} from './expansion-huts.js'
import {evening} from './evening.js'
import {shadowList,thriftyShadow} from './chairlift-finish.js'
import {pisteForm,netForm,netMaterial,boardForm,tapeForm,finishForm,finishWord,gateForm} from './piste-furniture.js'
import {homesteads,homeMaterial,lamps,drawnGround,settle,Crafted,drawVillageHome} from './homestead.js'
import {finishVillage,villageSolid} from './village.js'
import {SeasonDecor,seasonSites} from './season.js'
import {things,crags,fenceTop,drawBeside,drawFence} from './beside.js'
import {detailedTrailProp,fixedScreen,craftTrailProp} from './trail-craft.js'
const {abs,min,max,cos,sin,round}=Math
const posts='#ff451c',netRed='#e3261c',padYellow='#f4c417',navy='#122336',wood='#6c4232',snow='#edf3ff',slate='#495967',iron='#253647',glass='#283c4e',lamp='#ffcf80'
const coat=(b,finish)=>{b.parts.at(-1).userData.propFinish=finish}
// What piste-furniture.js puts a better one in the place of, on High and Ultra.
// `better` draws that one, for what is not in the section's plan.
const plainOnly=(b,draw,better)=>{const n=b.parts.length;draw();if(better)(b.extras??=[]).push(better);for(const g of b.parts.slice(n))g.userData.furniture=true}

const machine=h=>h.kind==='cannon'||h.kind==='groomer',lone=q=>q.homes?.length>0&&q.homes.every(machine)

// The box the sun's shadows were drawn in last frame. What lies outside it need not be drawn for its shadow.
const shadowBox=scene=>{let sun;scene?.traverse(o=>{if(o.isDirectionalLight&&o.castShadow)sun=o});return sun?.shadow.getFrustum()}

// Visual support only: keep the old plinth footprint and top. Check its
// full perimeter before extending the buried edge, and leave sites whose
// footprint comes too close to the piste to the owner of the course plan.
function groundSkirt(c,x,y,d,scale){
  let drop=0
  const co=cos(.29),si=sin(.29),bottom=y-.76*scale
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    if(abs(i)<4&&abs(j)<4)continue
    const u=3.12*scale*i/4,v=2.33*scale*j/4
    const X=x+co*u+si*v,D=d+si*u-co*v
    if(abs(X-c.center(D))<c.half(D)+.24)return 0
    drop=max(drop,bottom-c.heightAt(X,D))
  }
  return drop>.16&&drop<2.8?drop+.10:0
}
function skirtMaterial(mat){
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.onBeforeCompile=s=>{
    compile.call(mat,s)
    s.vertexShader='attribute float foundationDrop;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ntransformed.y-=foundationDrop;')
  }
  mat.customProgramCacheKey=()=>key+'|grounded-skirt'
  return mat
}

// Each resort builds its huts its own way: [wall, board, board, roof].
export const huts={arolla:['#3a2a22','#2f211b','#46322a','#5b5f63'],kestrel:['#8a5a2b','#7a4e24','#9a6832','#2f5d3a'],asahi:['#2b2623','#231f1d','#352e2a','#5a2a22'],
  lumiere:['#9a7a56','#8a6c4a','#a98862','#3a3f48'],boreal:['#8c2f26','#7d2820','#9b382d','#1f2226'],tasman:['#6f7f78','#62726b','#7c8c85','#a23a2a'],
  cairn:['#d8d6cc','#c9c7bc','#e2e0d6','#3c4650'],condor:['#b07a3a','#9e6c32','#c08843','#8f4a2f']}
// Walls, roof, rails and the chimney are identical within a palette. Build
// their local mesh once, then fit each clone to its own snow and add its own
// seeded icicles and skis. No geometry, colour or draw range is simplified.
const chaletTemplates=new Map()
function chaletShell(wall,boardA,boardB,roof){
  const key=[wall,boardA,boardB,roof].join('|')
  if(chaletTemplates.has(key))return chaletTemplates.get(key)
  const house=new Parts()
  house.block(wall,0,1.27,0,6,4.3,4.4)
   .block(slate,0,.09,0,6.24,1.7,4.66)
  const first=house.parts[0].attributes.position.count,skirt=house.parts[1].attributes.position,base=[]
  for(let i=0;i<skirt.count;i++)if(skirt.getY(i)<0)base.push(first+i)
  for(let i=0;i<14;i++)house.block(i%2?boardA:boardB,0,1+i*.17,0,6.12,.145,4.51)
  for(const s of [-1,1]){
    for(let j=0;j<7;j++){
      house.block(wall,0,3.37+.19*j,0,6.15-6.06*j/7,.215,4.53)
    }
    house.block(roof,1.8*s,4.1,0,4.06,.23,5.9,0,0,0,-s*.41)
     .block(snow,1.8*s,4.43,0,4.3,.6,6.12,.2,0,0,-s*.41)
     .block(wood,s*3.05,1.86,0,.27,3.12,4.83)
    for(let j=-1;j<2;j++){
      house.block(iron,j*1.84,2.1,2.306*s,1.18,1.45,.13)
       .block(lamp,j*1.84,2.1,2.391*s,1.06,1.32,.055)
       .block(wood,j*1.84,2.1,2.43*s,.08,1.32,.055)
       .block(wood,j*1.84,2.24,2.43*s,1.1,.08,.055)
       .block(snow,j*1.84,1.45,2.43*s,1.22,.12,.21)
       .block(iron,3.2*s,2.07,j*1.29,.16,1.39,.8)
       .block('#ffd497',3.29*s,2.07,j*1.29,.09,1.17,.66)
    }
    house.block(wood,0,1.1,2.85*s,7,.31,1.16)
     .block(wood,0,1.75,3.35*s,7,.12,.12)
     .block(snow,0,1.87,3.35*s,7,.12,.12)
    for(let k=-7;k<8;k++)house.block(wood,k*.46,1.42,3.35*s,.08,.62,.08)
  }
  house.block(slate,-1.8,4.87,-1,.63,2.9,.58).block(snow,-1.8,6.30,-1,.77,.17,.70,.06)
  const entry={g:house.geo(),base,first,count:skirt.count}
  // Only source-buffer templates; no Three material or GPU allocation is kept.
  if(chaletTemplates.size>=12)chaletTemplates.delete(chaletTemplates.keys().next().value)
  chaletTemplates.set(key,entry);return entry
}
// `ground` is the snow as it is drawn: what stands beside the hut stands on that.
export function chalet(b,x,y,z,ground,scale=1,[wall,boardA,boardB,roof]=[wood,'#59331f','#703e24',navy]){
  const {g,base,first,count}=chaletShell(wall,boardA,boardB,roof),shell=g.clone()
  const local=(u,v)=>(ground(x+scale*(u*cos(.29)+v*sin(.29)),z+scale*(v*cos(.29)-u*sin(.29)))-y)/scale
  let deep=-.76
  for(let i=-3;i<=3;i++)for(const s of [-1,1])deep=min(deep,local(i*1.04,s*2.33)-.1,local(s*3.12,i*.78)-.1)
  deep=max(deep,-4.5)
  for(const i of base)shell.attributes.position.setY(i,deep)
  const house=new Parts();house.parts.push(shell)
  // Icicles hang from the snow overhang, longest where the eave drips most.
  const icy=random(round(x*7+z*3))
  for(const s of [-1,1])for(let k=0;k<13;k++){
    const l=.15+.6*icy()**2,u=(k-6)*.44+(icy()-.5)*.2
    house.add(new T.ConeGeometry(.04+.03*icy(),l,4,1,true).rotateX(PI),'#d6e9f6',3.62*s,3.22-l/2,u)
  }
  // Someone's skis and poles stuck upright in the bank by the wall.
  const bank=clamp(local(3.45,-1.4),-4.5,1.2)
  for(const [dx,c] of [[0,'#d8322a'],[.13,'#d8322a'],[.42,iron],[.5,iron]])house.block(c,3.5,bank+.62,-1.7+dx,.05,1.62,c===iron?.025:.085,0,0,0,-.12)
  house.add(new T.ConeGeometry(.6,.4,7,1,true),snow,3.45,bank+.05,-1.4)
  b.add(house.geo().scale(scale,scale,scale),null,x,y,z,0,.29)
  b.parts.at(-1).userData.home={kind:'chalet',x,y,d:-z,scale,yaw:.29,colours:[wall,boardA,boardB,roof]}
  b.parts.at(-1).userData.support={shape:'chalet',x,y,d:-z,scale,base,first,count}
}
export function boulder(b,x,y,z,r,{shape,axis,tone,tall=1},beds,wind){
  // One craggy mesh: jittered lump split by joint planes into flat faces,
  // cold strata, dark lichen on the steep shaded faces, snow where a face
  // looks up and a drift tail in the lee. Shape, axis and tone come from
  // the plan (sceneryPlan), drawn in the same rng order as ever.
  const h=(.53+.48*shape)*tall,w=.79+.38*tone,l=1.03+.51*(1-shape)
  const raw=new T.DodecahedronGeometry(r,1)
  raw.deleteAttribute('normal');raw.deleteAttribute('uv')
  const g=mergeVertices(raw,1e-4),p=g.attributes.position
  raw.dispose()
  const hash=(a,b,c)=>{const v=sin(a*127.1+b*311.7+c*74.7+x*.37+z*.71)*43758.5;return v-Math.floor(v)}
  // A bedding plane tilted with the mountain's dip, then steep joints.
  const cuts=[[.18*(hash(1,1,1)-.5),1,.18*(hash(2,2,2)-.5),.62+.22*hash(3,3,3)]]
  for(let k=0;k<4;k++){const a=hash(k,7,1)*TAU,t=.5*hash(k,8,2)-.15;cuts.push([cos(a)*cos(t),sin(t),sin(a)*cos(t),.72+.26*hash(k,9,3)])}
  const v=new T.Vector3()
  for(let i=0;i<p.count;i++){
    const k=1+.24*(hash(Math.round(p.getX(i)*40),Math.round(p.getY(i)*40),Math.round(p.getZ(i)*40))-.5)
    v.set(p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k)
    for(const [nx,ny,nz,o] of cuts){
      const n=Math.hypot(nx,ny,nz),e=(v.x*nx+v.y*ny+v.z*nz)/n-o*r
      if(e>0)v.set(v.x-nx/n*e,v.y-ny/n*e,v.z-nz/n*e)
    }
    p.setXYZ(i,v.x,v.y,v.z)
  }
  g.scale(w,h,l).rotateX(.19*(shape-.5)).rotateY(axis)
  // Hard facets: broken rock, not a pebble.
  const f=g.toNonIndexed();g.dispose()
  f.computeVertexNormals()
  const q=f.attributes.position,n=f.attributes.normal,col=new Float32Array(q.count*3),rock=new T.Color(tone<.32?'#6c737d':tone<.67?'#5a616b':'#4a5058').lerp(new T.Color(beds[tone<.5?1:0]),.5),white=new T.Color(snow),lichen=new T.Color('#2c312c'),c=new T.Color()
  for(let v=0;v<q.count;v++){
    const fy=q.getY(v)/(r*h),band=.84+.3*hash(Math.round(fy*5+q.getX(v)*.06),1,2),ny=n.getY(v)
    // Lichen and wet streaks darken the steep faces turned away from the sun.
    const dark=Math.max(0,.45-Math.abs(ny))*(.5+.5*n.getZ(v))
    const cover=clamp((ny-.34-.2*hash(v/3|0,3,4)+.2*fy)/.16)
    c.copy(rock).multiplyScalar(band).lerp(lichen,min(.6,dark*1.4)).lerp(white,cover)
    c.toArray(col,v*3)
  }
  f.setAttribute('color',new T.BufferAttribute(col,3))
  // High and Ultra draw a broken rock in its place (rock-forms.js); it, its
  // drift and its chip are found again in the baked section by these marks.
  f.userData.stone={x,y,z,r,scale:[w,h,l],tilt:.19*(shape-.5),axis}
  b.add(f,null,x,y,z)
  // Drifted snow trails downwind of the bigger rocks and banks against them.
  if(r>1.1){
    const tail=new T.SphereGeometry(1,7,4,0,TAU,0,PI/2).scale(r*.62*w,r*.34*h,r*1.1).rotateY(Math.atan2(wind.dx,wind.dz))
    tail.userData.stone={lid:true}
    b.add(tail,snow,x+wind.dx*r*.7,y+.24,z+wind.dz*r*.7)
  }
  if(tone>.54){
    const chip=new T.IcosahedronGeometry(.5*r)
    chip.scale(1,.86,1.32).rotateY(axis+.75)
    const at=[x-.52*r,y+.07*r,z+.87*r]
    chip.userData.stone={x:at[0],y:at[1],z:at[2],r:.5*r,scale:[1,.86,1.32],tilt:0,axis:axis+.75}
    b.add(chip,new T.Color('#44505b').lerp(new T.Color(beds[0]),.5),...at)
  }
}
// B-net: red poles carrying a tall red net that sags from pole to pole,
// with a yellow crash pad where a faller would meet the first and last pole.
export function netRun(b,net,run){
  run.forEach((p,i)=>{
    b.block(netRed,p.x,p.y+.95,p.z,.07,2.1,.07,0,0,0,.06*sin(p.x*3.1+p.z*1.7))
    coat(b,propFinish.paint)
    const q=run[i+1]
    if(!i||!q){
      const o=q||run[i-1]
      b.block(padYellow,p.x,p.y+.7,p.z,.34,1.3,.62,0,0,Math.atan2(o.x-p.x,o.z-p.z))
      coat(b,propFinish.fabric)
    }
    if(!q)return
    const u=Math.hypot(q.x-p.x,q.z-p.z)/.42,v=net.u,i0=net.pos.length/3,mx=(p.x+q.x)/2,my=(p.y+q.y)/2,mz=(p.z+q.z)/2
    net.pos.push(p.x,p.y+.1,p.z,mx,my+.1,mz,q.x,q.y+.1,q.z,q.x,q.y+1.86,q.z,mx,my+1.7,mz,p.x,p.y+1.86,p.z)
    net.uv.push(v,0,v+u/2,0,v+u,0,v+u,1,v+u/2,.91,v,1)
    net.idx.push(i0,i0+1,i0+4,i0,i0+4,i0+5,i0+1,i0+2,i0+3,i0+1,i0+3,i0+4)
    net.u=v+u
  })
}
export function fencing(b,net,c,{poles,lamps,net:run}){
  // Edge poles in the run's colour (signage.js). Looking downhill the
  // right-hand pole has an orange top, the left-hand one does not, so a
  // rider in flat light knows which edge is which. Each stands in a
  // little cone of snow kicked up against it.
  for(const {x,d,s,on=c} of poles)plainOnly(b,()=>{
    const z=-d,y=c.heightAt(x,d),t=-.05*s
    b.block(poleColor(on),x,y+.78,z,.09,1.96,.09,0,0,0,t);coat(b,propFinish.paint)
    b.block(snow,x-.045*s,y+1.2,z,.093,.13,.093,0,0,0,t);coat(b,propFinish.reflector)
    b.add(new T.ConeGeometry(.21,.17,6,1,true),snow,x,y+.02,z)
    if(s>0){b.block(poleTop(on),x-.083,y+1.63,z,.096,.3,.096,0,0,0,t);coat(b,propFinish.paint)}
  })
  for(const {x,d,s} of lamps){
    const z=-d,y=c.heightAt(x,d)
    b.block(iron,x,y+3.86,z,.19,8.61,.19)
     .block(iron,x-s*.81,8.04+y,z,2,.16,.16)
     .block(slate,x-s*1.68,7.83+y,z,1.35,.63,.41,0,.52*s)
     .block('#ffffff',x-s*1.68,7.75+y,z+.2,1.27,.54,.18,0,.52*s)
  }
  if(run)plainOnly(b,()=>{
    netRun(b,net,run)
    snowBank(b,run)
  })
}
// Netting as one mesh. Up close it is open; from far off the cords merge into a red veil, as netting does.
export function netVeil(root,net){
  const g=new T.BufferGeometry()
  g.setIndex(net.idx)
  g.setAttribute('position',new T.Float32BufferAttribute(net.pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(net.uv,2))
  g.computeVertexNormals()
  const map=canvasTexture(64,64,(ctx,w,h)=>{
    ctx.fillStyle='rgba(227,38,28,.46)';ctx.fillRect(0,0,w,h)
    ctx.strokeStyle=netRed;ctx.lineWidth=4.5
    for(let k=0;k<=w;k+=16){ctx.beginPath();ctx.moveTo(k,0);ctx.lineTo(k,h);ctx.moveTo(0,k);ctx.lineTo(w,k);ctx.stroke()}
  })
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.repeat.set(1,4.4)
  const mesh=put(root,g,new T.MeshLambertMaterial({map,transparent:true,alphaTest:.08,depthWrite:false,side:T.DoubleSide}))
  mesh.castShadow=false
  mesh.renderOrder=2
  return mesh
}
// Red safety netting on the outside of the sharpest bends (top tenth), where a fall runs off the piste.
export function bendEdges(c,d0,d1){
  const runs=[]
  for(const s of [-1,1]){
    let run=null
    for(let d=Math.max(d0,10);d<Math.min(d1,c.length-15);d+=3){
      const x=c.center(d)+s*(c.half(d)+.9),bend=c.center(d+8)-2*c.center(d)+c.center(d-8)
      if(-s*bend>.52){(run??=(runs.push([]),runs.at(-1))).push({x,d,y:c.heightAt(x,d)})}else run=null
    }
  }
  return runs.filter(r=>r.length>1)
}
function dropFence(b,net,c,bends){
  for(const run of bends){
    const pts=run.map(p=>({x:p.x,y:p.y,z:-p.d}))
    netRun(b,net,pts)
    // Where a fall would carry into the net, long yellow mattresses line its
    // piste side, as on any race slope.
    const s=Math.sign(run[0].x-c.center(run[0].d))
    for(let i=0;i+1<pts.length;i++){
      const p=pts[i],q=pts[i+1],dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz)
      b.block(padYellow,(p.x+q.x)/2-s*.22,(p.y+q.y)/2+.42,(p.z+q.z)/2,l-.12,.86,.24,0,0,Math.atan2(-dz,dx),Math.atan2(q.y-p.y,l))
      coat(b,propFinish.fabric)
    }
    snowBank(b,pts,.42)
  }
}
// A low ridge of snow along the foot of a fence, drifted and pushed up by
// the groomer: two sloped faces per span.
export function snowBank(b,run,w=.34){
  const pos=[]
  for(let i=0;i+1<run.length;i++){
    const p=run[i],q=run[i+1],l=Math.hypot(q.x-p.x,q.z-p.z)||1,nx=-(q.z-p.z)/l*w,nz=(q.x-p.x)/l*w
    const h=k=>.13+.09*sin(k*2.3+p.x),ridge=(o,k)=>[o.x,o.y+h(k),o.z],foot=(o,sg)=>[o.x+sg*nx,o.y-.06,o.z+sg*nz]
    for(const sg of [-1,1]){
      const a=foot(p,sg),b2=foot(q,sg),cc=ridge(q,i+1),d=ridge(p,i)
      pos.push(...(sg>0?[...a,...cc,...b2,...a,...d,...cc]:[...a,...b2,...cc,...a,...cc,...d]))
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  b.add(g,snow)
}
const gantry=(b,c)=>plainOnly(b,()=>plainGantry(b,c),(f,ground,wind)=>finishForm(f,c,ground,wind))
function plainGantry(b,c){
  const d=c.length,x=c.center(d),y=c.heightAt(x,d),z=-d
  const width=c.half(d)+1.2
  for(const s of [-1,1]){
    const xx=x+s*width
    b.block(iron,xx,y+2,z,.38,9,.38);coat(b,propFinish.steel)
    b.block(posts,xx,y+.72,z,.81,4.8,.8,.12);coat(b,propFinish.fabric)
    b.block(snow,xx,y+5.67,z,.41,.47,.45);coat(b,propFinish.cap)
    b.bar(slate,.048,[xx,y+5,z],[xx+s*4,y,z+6])
    coat(b,propFinish.steel)
  }
  b.block(navy,x,y+5.94,z,width*2+.85,1.52,.53);coat(b,propFinish.paint)
  b.block('#d9fe33',x,y+6.75,z,width*2+.85,.13,.61);coat(b,propFinish.paint)
  for(let i=0;i<8;i++)for(const s of [-1,1])for(let j=0;j<3;j++){
    const k=x+(width-i*.51-.8)*s
    b.block((i+j)%2?snow:navy,k,y+5.49+.44*j,z+.28,.51,.44,.024)
  }
}
// Each resort dresses its guests differently; helmets and pants stay muted.
const outfits=[['#d8322a','#1f5fbf','#f2f2f2','#f0b323','#2d2d2d'],['#2a7d6f','#e86f2c','#3a3f8f','#c9c2b0','#9c2638'],
  ['#5b8f2a','#f4d03f','#2b2b2b','#4a7fb5','#e45b9a'],['#ff4f6d','#33c1d6','#7d4dc2','#ffe14d','#1e1e1e'],
  ['#1b3b6f','#c8a165','#8c1c13','#e9e4d8','#4f6d7a'],['#ff7a00','#00a19a','#e8e8e8','#b51f5a','#3155c4']]
const pants=['#1c2230','#2f3a2c','#3b3f46','#121212','#4b3a2a'],helmets=['#f4f4f4','#1d1d1d','#c0c6cc','#2c4f7c']
// Where the groomer is parked: on snow that rises no more than 1.3 m under its whole length, blade to tiller, beside the
// loading terminal (d0) or as near to it as there is any; failing that, on the flattest there is. Off the nets and out of a
// rider's reach: along the piste, or square to it with its blade to the snow.
const parked=new WeakMap()
function parking(c,d0,liftX,spots){
  if(parked.has(c))return parked.get(c)
  // Both the choice and the fit use the snow as it is drawn.
  const s0=liftX>c.center(d0)?-1:1,G=berthGround(c)
  let best={x:c.center(d0)+s0*(c.half(d0)+5.5),d:d0,ry:s0*PI/2+.35},least=Infinity
  const rise=(x,d,ry)=>{
    let lo=Infinity,hi=-Infinity
    for(const v of [-4,3.8,0,-2,1.9])for(const u of [-2,2,0,-1,1]){
      const X=x+u*cos(ry)+v*sin(ry),D=d-v*cos(ry)+u*sin(ry),y=G(X,D);lo=min(lo,y);hi=max(hi,y)
      if(hi-lo>=least||abs(X-c.center(D))<c.half(D)+3.3)return Infinity
    }
    return hi-lo
  }
  // An open mountain draws no groomer and has no one lift to park it by.
  for(let far=0;!c.open&&far<=600&&least>1.3;far+=6)for(const d of far?[d0+far,d0-far]:[d0])if(d>50&&d<c.length-20)for(const s of [s0,-s0])for(const out of [5.7,7,8.5,10,12,16,21,26]){
    const x=c.center(d)+s*(c.half(d)+out)
    for(const ry of out>8?[s*PI/2+.35,.1]:[.1]){
      const steep=least>1.3?rise(x,d,ry):Infinity
      if(steep===Infinity||underLift(c,x,d,4.5)||gondolaClear(c,x,d,3.2,4.5)||spots.some(p=>p.d&&Math.hypot(p.x-x,p.d-d)<6))continue
      best={x,d,ry};least=steep
    }
  }
  if(!c.open)best.shoe=shoePlane(G,best.x,best.d,best.ry)
  parked.set(c,best)
  return best
}
// Static resort life kept clear of the piste: a lift queue with an attendant at
// the loading terminal, one at the top terminal, and spectators past the finish.
export function crowdSpots(c){
  // The queue, the attendants and the ticket hut stand outside the lift's
  // stations, on whichever side of the run it is (lift-plan.js `side`):
  // mirrored across, turned the other way about.
  const rng=random(c.seed*7+3),{nodes,side}=cable(c),spots=[]
  const low=nodes.at(-1),top=nodes[0]
  for(let i=0;i<7;i++){
    const kind=['queue','queue','board','queue','carry','queue','board'][(i+Math.floor(rng()*3))%7]
    spots.push({kind,x:low.x+side*(4.8+i*1.15+rng()*.25),d:-low.z+(rng()-.5)*.7+(i%2)*.45,ry:side*(-PI/2+(rng()-.5)*.5)})
  }
  spots.push({kind:'attendant',x:low.x+side*4.2,d:-low.z+2.6,ry:-side*PI*.8})
  spots.push({kind:'attendant',x:top.x+side*4.4,d:-top.z-2.4,ry:-side*PI*.3})
  for(let i=0;i<5;i++){
    const s=i%2?1:-1,d=c.length+5+i*2.2+rng()
    spots.push({kind:['queue','carry','board'][i%3],x:c.center(d)+s*(c.half(d)+3+rng()*2),d,ry:s*PI/2+(rng()-.5)*.8})
  }
  // A groomer parked beside the loading terminal and snow cannons along the lower piste edge.
  const cat={kind:'groomer'};spots.push(cat)
  for(let d=120;d<c.length-20;d+=70+rng()*30){
    // Clear of the band a rider can reach (half + 3.45 m), so no cannon makes a pocket against the bank.
    const s=Math.round(d/10)%2?1:-1,x=c.center(d)+s*(c.half(d)+4.5)
    if(nodes.some(n=>Math.hypot(x-n.x,d+n.z)<8))continue
    spots.push({kind:'cannon',x,d,ry:-s*PI/2+(rng()-.5)*.6})
  }
  // Ski school past the finish: an instructor in school red facing five small pupils.
  const kd=c.length+16,ks=-1,kx=c.center(kd)+ks*(c.half(kd)+7)
  spots.push({kind:'queue',x:kx,d:kd,ry:ks*PI/2,jacket:'#d42a22'})
  for(let i=0;i<5;i++){
    const a=(i-2)*.42
    spots.push({kind:['carry','queue','board','queue','carry'][i],x:kx-ks*2.6*Math.cos(a),d:kd+2.6*Math.sin(a),ry:-ks*PI/2-a,s:.62,jacket:['#f0b323','#33c1d6','#ff7a00'][i%3]})
  }
  // Ticket hut at the end of the lift queue, and a bench facing the finish.
  const hut={x:low.x+side*3.2,d:-low.z-5.5,ry:-side*PI/2}
  const bd=c.length+10.5,bench={x:c.center(bd)+c.half(bd)+8.5,d:bd,ry:-PI/2}
  Object.assign(cat,parking(c,-low.z-9,low.x,spots))
  // Trail board at the start, on the side away from the lift line.
  const sd=19,ss=low.x>c.center(sd)?-1:1
  const sign={x:c.center(sd)+ss*(c.half(sd)+2.6),d:sd,ry:-ss*.55}
  return {spots,sign,hut,bench,palette:outfits[Math.floor(rng()*outfits.length)]}
}
// Run colours follow the European grading, measured from each run's own
// steepness on the course ridden (identity.js levelOn): green, blue, red, black, the orange of an itinerary, or the park's.
function trailSign(at,parent,c,ground){
  const {sign:{x,d,ry}}=crowdSpots(c),y=c.heightAt(x,d),{paint:col,label:grade}=levelOn(c),label=grade.toUpperCase(),b=at(d)
  // Turned toward the piste so riders read it on approach.
  const ax=Math.cos(ry),az=-Math.sin(ry)
  const legs=[]
  plainOnly(b,()=>{
  for(const s of [-1,1]){
    const X=x+s*.82*ax,D=d-s*.82*az,baseY=min(y-.3,ground(X,-D)-.1)
    legs.push({x:X,y:baseY,d:D})
    b.bar(iron,.05,[X,baseY,-D],[X,y+2.35,-D])
    coat(b,propFinish.steel)
    // The board lever stays fixed and upright. Its legs meet their own
    // patches of snow, not the height at the board's midpoint.
    const leg=b.parts.at(-1),p=leg.attributes.position,base=[]
    for(let i=0;i<p.count;i++)if(p.getY(i)<baseY+.001)base.push(i)
    leg.userData.support={shape:'leg',x:X,y:baseY,d:D,base}
  }
  b.block(navy,x-.04*Math.sin(ry),y+1.78,-d-.04*Math.cos(ry),1.92,1.08,.06,0,0,ry)
  coat(b,propFinish.paint)
  },(f,g,wind)=>boardForm(f,{x,y,d,ry},legs,g,wind))
  const art=detailed=>(ctx,w,h)=>{
    ctx.fillStyle='#0d2c4f';ctx.fillRect(0,0,w,h)
    if(detailed)weatherPanel(ctx,0,0,w,h)
    ctx.strokeStyle='#f4f7fb';ctx.lineWidth=10;ctx.strokeRect(12,12,w-24,h-24)
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(92,h/2,52,0,TAU);ctx.fill()
    ctx.strokeStyle='#f4f7fb';ctx.lineWidth=6;ctx.stroke()
    ctx.fillStyle='#f4f7fb';ctx.font='bold 54px sans-serif';ctx.textAlign='center'
    ctx.fillText(String(c.route+1),92,h/2+19)
    ctx.textAlign='left';ctx.font=`bold ${c.name.length>12?38:52}px sans-serif`
    ctx.fillText(c.name.toUpperCase(),168,h/2-8,320)
    ctx.font='600 30px sans-serif';ctx.fillStyle='#bcd2ea'
    ctx.fillText(`${c.m.name} · ${label}`,168,h/2+42,320)
    if(detailed){panelFittings(ctx,0,0,w,h);wornPrint(ctx,0,0,w,h,c.seed%97)}
  }
  const map=canvasTexture(512,256,art(false))
  const face=put(parent,new T.PlaneGeometry(1.8,.96),new T.MeshLambertMaterial({map}),x+.002*Math.sin(ry),y+1.78,-d+.002*Math.cos(ry))
  face.rotation.y=ry
  face.userData.finishMap=()=>canvasTexture(512,256,art(true))
  return face
}
// `at(d)` is the batch of the stretch of run at d, so figures are drawn and
// shadowed only with the stretch they stand in, not from the far end.
// They stand on the snow as it is drawn (`ground`): off the piste it can lie
// well over or under the snow that is ridden.
function crowd(at,c,ground){
  const {spots,hut,bench:seat,palette}=crowdSpots(c),rng=random(c.seed*11+5)
  for(const {kind,x,d,ry,s=1,jacket,shoe} of spots){
    // After dark the lifts are shut: the groomer and the cannons stay, the people go home.
    if(c.m.dark&&kind!=='groomer'&&kind!=='cannon')continue
    const {p,c:slot,i:index}=people[kind],pos=new Float32Array(p.length),col=new Float32Array(p.length)
    for(let i=0;i<p.length;i++)pos[i]=p[i]*s/1000
    const tint=[palette[Math.floor(rng()*5)],pants[Math.floor(rng()*5)],helmets[Math.floor(rng()*4)],...fixed.slice(3)].map(h=>new T.Color(h))
    if(jacket)tint[0].set(jacket)
    tint[10]=new T.Color([palette[Math.floor(rng()*5)],'#f2f4f6','#1d2026'][Math.floor(rng()*3)])
    // The people are the crowd's own (folk.js posted()). Their dyes above are still drawn, so the machines keep theirs.
    if(kind!=='groomer'&&kind!=='cannon')continue
    for(let v=0;v<slot.length;v++)tint[slot[v]].toArray(col,v*3)
    const y=ground(x,-d),e=kind==='groomer'?2+2*abs(sin(ry)):.6,f=kind==='groomer'?2+2*abs(cos(ry)):.6
    const gx=clamp((ground(x+e,-d)-ground(x-e,-d))/2/e,-.6,.6),gz=clamp((ground(x,-d+f)-ground(x,-d-f))/2/f,-.6,.6)
    const home={kind,x,y,d,scale:1,yaw:ry,lean:[gx,gz],...shoe}
    settle(pos,home)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(pos,3))
    g.setAttribute('color',new T.BufferAttribute(col,3))
    g.setIndex(Array.from(index))
    // Weld each body part so jackets and helmets shade round, not faceted.
    const smooth=mergeVertices(g,1e-4)
    g.dispose()
    smooth.computeVertexNormals()
    at(d).add(smooth,null,x,home.y,-d,0,ry)
    at(d).parts.at(-1).userData.home=home
  }
  // Built at the origin, then dropped in place facing +z (local front).
  const h=new Parts()
  // A stone plinth keeps the hut grounded on steep banks.
  h.block(slate,0,-1.,0,2.5,2.2,2).block(wood,0,1.2,0,2.4,2.4,1.9).block(slate,0,2.55,0,2.9,.3,2.4).block(snow,0,2.93,0,3,.5,2.5,.2)
   .block(glass,0,1.55,.96,1.5,.8,.04).block(wood,0,1.05,1.12,1.7,.08,.36).block('#f2c21b',0,2.15,.98,1.6,.34,.05)
   .block('#d42a22',0,1.98,1.22,2.2,.06,.55,0,-.35)
  const hutY=Math.min(...[[-1.3,-1],[-1.3,1],[1.3,-1],[1.3,1]].map(([u,v])=>c.heightAt(hut.x+u,hut.d+v)))
  at(hut.d).add(h.geo(),null,hut.x,hutY,-hut.d,0,hut.ry)
  at(hut.d).parts.at(-1).userData.home={kind:'kiosk',x:hut.x,y:hutY,d:hut.d,scale:1,yaw:hut.ry}
  // Blue fabric lane dividers funnel the lift queue, as at any busy base station.
  const {nodes,side:lift}=cable(c),low=nodes.at(-1),blue='#1763d6'
  for(const side of [-1,1])for(let k=0;k<4;k++){
    const x=low.x+lift*(4.4+k*2.3),x1=x+lift*1.5,d=-low.z+.2+side*1.5,y=ground(x,-d),y1=ground(x1,-d)
    plainOnly(at(d),()=>at(d).block(blue,x,y+.5,-d,.05,1.2,.05).block(blue,x1,y1+.5,-d,.05,1.2,.05)
     .block(blue,(x+x1)/2,(y+y1)/2+.72,-d,1.5,.5,.03,0,0,0,lift*Math.atan((y1-y)/1.5)),
      (f,g,wind)=>tapeForm(f,[x,-d],[x1,-d],blue,g,wind))
  }
  bench(at(seat.d),seat.x,c.heightAt(seat.x,seat.d),seat.d,seat.ry)
}
export function bench(b,x,y,d,yaw=0){
  const e=new Parts()
  for(const x of [-.8,.8])e.block(iron,x,.22,0,.07,.44,.42).block(iron,x,.62,-.2,.07,.5,.06)
  e.block(wood,0,.46,0,2,.06,.42).block(wood,0,.7,-.22,2,.18,.05).block(snow,0,.5,0,2,.03,.4)
  b.add(e.geo(),null,x,y,-d,0,yaw)
  b.parts.at(-1).userData.home={kind:'bench',x,y,d,scale:1,yaw}
}
// Packed, footprinted snow where people stand (ski school, bench): terrain-hugging decals sharing one texture.
function trampled(parent,c){
  // shortcut: flat finish-area patches only; on steep banks (lift queue, hut) a decal cannot follow the drawn terrain, needs a snow-shader mask.
  const {bench}=crowdSpots(c)
  const kd=c.length+16,kx=c.center(kd)-(c.half(kd)+7)
  const patches=[[kx+1.4,kd,4.2,4.6],[bench.x-1.9,bench.d,2.4,2.4]]
  const pos=[],uv=[],idx=[],n=8,ground=drawnGround(c)
  for(const [x0,d0,sx,sd] of patches){
    const base=pos.length/3
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
      const x=x0+(i/n-.5)*sx,d=d0+(j/n-.5)*sd
      const y=ground(x,-d)
      pos.push(x,y+.06,-d);uv.push(i/n,j/n)
      if(i<n&&j<n){const a=base+i*(n+1)+j;idx.push(a,a+n+1,a+1,a+1,a+n+1,a+n+2)}
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  const map=canvasTexture(128,128,(ctx,w,h)=>{
    const r=random(17)
    const fade=ctx.createRadialGradient(w/2,h/2,8,w/2,h/2,w/2)
    fade.addColorStop(0,'rgba(168,180,198,.75)');fade.addColorStop(.65,'rgba(178,190,208,.45)');fade.addColorStop(1,'rgba(190,200,218,0)')
    ctx.fillStyle=fade;ctx.fillRect(0,0,w,h)
    // Boot and ski-tail prints, dense in the middle, sparse at the edge.
    for(let k=0;k<70;k++){
      const a=r()*TAU,q=Math.sqrt(r())*w*.42,x=w/2+Math.cos(a)*q,y=h/2+Math.sin(a)*q
      ctx.fillStyle=`rgba(132,146,170,${.22+.28*r()})`
      ctx.beginPath();ctx.ellipse(x,y,2.2,4.4,r()*PI,0,TAU);ctx.fill()
    }
  })
  const m=put(parent,g,new T.MeshLambertMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}))
  m.receiveShadow=true
  return m
}
// Moves a footprint of radius f at (x,d) outward, to side s, until it is
// clear of the boxes and people in `keep` (folk.js keepClear).
export function outward(keep,x,d,f,s){
  for(let moved=true;moved;){
    moved=false
    for(const [x0,x1,d0,d1] of keep.boxes)if(x>x0-f&&x<x1+f&&d>d0-f&&d<d1+f){x=s>0?x1+f:x0-f;moved=true}
    for(const p of keep.spots){const w=(f+.5)**2-(d-p.d)**2;if(w>0&&abs(x-p.x)<Math.sqrt(w)-1e-9){x=p.x+s*Math.sqrt(w);moved=true}}
  }
  return x
}
// A line of netting starts out at the deep-snow bank, as nets are hung
// from the trees, so nobody rides in behind one from above. Its lower end
// stays open: whoever jumps it can ride out at the bottom.
// Where another line of netting on the same side already stands in the 12 m
// above (the same bend netted on from the section before, a fence by a
// bend), it carries on from that line's lowest post there instead: a
// diagonal from the bank across that line would close a pocket, open
// uphill and shut below, that a rider behind the netting cannot leave.
function wrapped(c,run,others=[]){
  const s=Math.sign(run[0].x-c.center(run[0].d))
  let from=null
  for(const o of others)if(o!==run)for(const p of o)if(p.d<run[0].d-.5&&p.d>=run[0].d-12&&Math.sign(p.x-c.center(p.d))===s&&!(from?.d>=p.d))from=p
  if(from)return [{x:from.x,d:from.d,y:from.y},...run]
  const d=run[0].d-12,x=c.center(d)+s*(c.half(d)+3.95)
  return [{x,d,y:c.heightAt(x,d)},...run]
}
// The first, long piece of such a line in short ones that follow the snow: a wall does not hang through the air as netting does.
function followed(c,run){
  const [a,b]=run,n=Math.ceil(Math.hypot(b.x-a.x,b.d-a.d)/3)
  return [a,...Array.from({length:n-1},(_,i)=>{const x=mix(a.x,b.x,(i+1)/n),d=mix(a.d,b.d,(i+1)/n);return {x,d,y:c.heightAt(x,d)}}),...run.slice(1)]
}
// Whether a footprint of radius r at (x, d) reaches the chairlift's line,
// its two chair tracks or its stations (bullwheel, housing and the queue side).
export function underLift(c,x,d,r){
  const {nodes,side}=cable(c),top=-nodes[0].z,foot=-nodes.at(-1).z
  if(d<top-6-r||d>foot+8+r)return false
  let i=1
  while(i<nodes.length-1&&-nodes[i].z<d)i++
  const a=nodes[i-1],b=nodes[i],t=clamp((d+a.z)/(a.z-b.z)),u=side*(x-(a.x+(b.x-a.x)*t))
  return u>-r-4&&u<r+(d>foot-8?15:4.5)
}
// How far a chalet reaches across the run from its centre (3.5 by 3.45 m, turned .29).
const chaletReach=3.5*cos(.29)+3.45*sin(.29)
const chaletBox=(x,d,scale)=>shape({kind:'building',x,d,hx:3.5*scale,hz:3.45*scale,a:.29,h:6.3*scale})
// The standard hut's turned balcony can reach the loading pad even when
// its centre passes the circular cabin check. Keep its full corners out.
function balconyOnStation(c,x,d,scale){
  const line=gondolaLine(c)
  const ca=cos(.29)*scale,sa=sin(.29)*scale
  return [-3.85,3.85].some(u=>[-3.06,3.06].some(v=>{
    const dx=x+u*ca+v*sa-line.T.x,dd=d+u*sa-v*ca-line.T.d
    const along=dx*line.ox+dd*line.od,across=dx*line.nx+dd*line.nd
    return abs(across)<=gauge+.45&&[along,gondolaLength-along].some(q=>q>=-wheel-2&&q<=mouth+.5)
  }))
}
// Whether a box comes within .6 m of the piste edge on side s.
function onPiste(c,o,s){
  for(let u=o.d-o.R;u<=o.d+o.R;u+=.25)if(contact(o,c.center(u)+s*(c.half(u)+.6),u,0))return true
  return false
}
function landmarkBox(c,h){
  const {hx,z0,z1,h:roof}=hutDesigns[h.landmark]
  const box=placed('building',h.x,h.d,h.yaw,{cx:0,cz:(z0+z1)/2,hx,hz:(z1-z0)/2},roof,h.scale)
  return shape({...box,landmark:h.landmark,h:box.h+h.y-c.heightAt(box.x,box.d)})
}
// Find a relatively even shelf around each run's own distance marker. Check
// the outer deck and eaves, not just the building centre. The same turned
// footprint handles the forest, rider/camera bounds and siting checks.
function placeLandmark(c,sections,keep,drag,design,byCat){
  const id=c.m.id,[wanted,near]=design.sites[c.route]??[108+57*c.route,c.route%2?1:-1],{hx,z0,z1,h}=design
  const blocking=standing(c,{sections}).filter(p=>p.kind!=='rock'&&p.kind!=='pole').map(shape)
  const [bw,bz0,bz1]=design.base,[dw,dz0,dz1,dy]=design.deck
  for(const [scale,maxRelief] of [[1,2.8],[1,4.2],[.86,4.2],[.78,5.3],[.72,6.5]])for(const shift of [0,6,-6,12,-12,18,-18,24,-24]){
    const d=wanted+shift
    for(const s of [near,-near]){
      const yaw=-s*(1.22+(c.route%3-1)*.10)
      const ca=cos(yaw),sa=sin(yaw)
      for(let margin=1.25;margin<=4.25;margin+=.75){
        const x=c.center(d)+s*(c.half(d)+margin+scale*(hx*abs(ca)+z1*abs(sa)))
        const site={x,d,y:c.heightAt(x,d),yaw,scale,landmark:id}
        const box=landmarkBox(c,site),R=box.R
        if(onPiste(c,box,s)||abs(box.x-c.center(box.d))-R>c.half(box.d)+reach+body+.05)continue
        if(byCat(box.x,box.d,R)||underLift(c,box.x,box.d,R+.5)||kept(keep,box.x,box.d,R+.5))continue
        if(drag&&[box.d-R,box.d,box.d+R].some(u=>u>drag.d0-5&&u<drag.d1+5&&abs(box.x-drag.at(u))<R+4.7))continue
        if(blocking.some(o=>abs(o.d-box.d)<o.R+R+1&&contact(box,o.x,o.d,o.R+.60)))continue
        const at=(u,v)=>c.heightAt(x+scale*(u*ca+v*sa),d+scale*(u*sa-v*ca))
        const ground=[-bw,0,bw].flatMap(u=>[-bz0,0,bz1].map(v=>at(u,v)))
        const deck=[-dw,0,dw].flatMap(u=>[dz0,(dz0+dz1)/2,dz1].map(v=>at(u,v)))
        site.y=max(max(...ground),max(...deck)-dy*scale)+.15
        const feet=design.piers.map(([u,v,top])=>[u,v,(at(u,v)-site.y)/scale,top])
        if(max(...feet.map(([, ,y])=>-y*scale))>maxRelief)continue
        if(gondolaClear(c,box.x,box.d,site.y+h*scale-c.heightAt(box.x,box.d),R+.4))continue
        // The cable can dip along the length of the viewing deck: also
        // compare the same absolute roof height at the edges.
        if([-hx,0,hx].some(u=>[z0,0,z1].some(v=>gondolaClear(c,
          x+scale*(u*ca+v*sa),d+scale*(u*sa-v*ca),site.y+h*scale-at(u,v),.35))))continue
        site.piers=feet
        for(const q of sections)q.rocks=q.rocks.filter(o=>!contact(box,o.x,o.d,1.8*o.r+.55))
        sections[Math.floor((d+28)/90)].chalets.push(site)
        return
      }
    }
  }
}
// Where every static prop of the run stands, with no three.js: drawn by
// Scenery and turned into colliders by solids.js, so the two can never
// drift apart. One rng in the order the scenery always drew it.
export function sceneryPlan(c,keep=keepClear(c)){
  const rng=random(c.seed),drag=dragLine(c),sections=[],cat=crowdSpots(c).spots.find(p=>p.kind==='groomer'),byCat=(x,d,r)=>Math.hypot(x-cat.x,d-cat.d)<4.6+r
  let before=[]
  // The railings of a bridge and the like (solo-runs.js) stand in place of the netting there.
  const marks=(c.identity.marks||[]).filter(m=>fenceTop[m.kind]),sideOf=run=>Math.sign(run[0].x-c.center(run[0].d))
  const marked=run=>marks.some(m=>run[0].d<m.b+6&&run.at(-1).d>m.a-14&&(!m.side||m.side===sideOf(run)))
  for(let d=-28;d<c.length+230;d+=90){
    const bends=bendEdges(c,d,d+90).filter(run=>!marked(run))
    const q={d,poles:[],lamps:[],net:null,bends:[],rocks:[],gantry:false,chalets:[]}
    for(let i=0;i<5;i++){
      const u=d+18*i+4
      if(u<8||u>c.length-15)continue
      for(const s of [-1,1])q.poles.push({x:c.center(u)+s*(c.half(u)-.38),d:u,s})
    }
    if(c.m.weather===5)for(let u=d+12;u<d+90;u+=45){
      if(u<4)continue
      for(const s of [-1,1])q.lamps.push({x:c.center(u)+s*(c.half(u)+.54),d:u,s})
    }
    let fence=null
    if(d>0&&d<c.length-80&&rng()<.69){
      const s=rng()>.42?1:-1
      const run=[]
      for(let i=0;i<11;i++){
        const u=d+3.3*i,x=c.center(u)+s*(c.half(u)+.68)
        run.push({x,d:u,y:c.heightAt(x,u)})
      }
      if(!marked(run))fence=run
    }
    // Each line starts at the bank or from a line above it (wrapped()).
    const lines=[...before,...bends,...fence?[fence]:[]]
    q.bends=bends.map(run=>wrapped(c,run,lines))
    const posts=run=>run.map(p=>({x:p.x,y:p.y,z:-p.d}))
    // A piste with a fence of its own has that one round its bends too.
    if(c.look?.fence){q.rails=[...q.bends,...fence?[wrapped(c,fence,lines)]:[]].map(run=>posts(followed(c,run)));q.bends=[]}
    else if(fence)q.net=posts(wrapped(c,fence,lines))
    for(const m of marks)for(const s of m.side?[m.side]:[-1,1]){
      const a=max(d,m.a),b=min(d+90,m.b),n=Math.ceil((b-a)/3)
      if(n<1)continue
      const run=Array.from({length:n+1},(_,i)=>{const u=a+(b-a)*i/n,x=c.center(u)+s*(c.half(u)+.68);return {x,d:u,y:c.heightAt(x,u)}})
      ;(q.marks??=[]).push([m.kind,posts(a===m.a?followed(c,wrapped(c,run)):run)])
    }
    before=lines.slice(before.length)
    // A piste with a look of its own (piste-looks.js) has bigger boulders and fewer, or smaller ones and more.
    const big=c.look?.rock??1,rocky=big&&min(20,round(12/big))
    for(let i=0;i<rocky;i++){
      const u=d+rng()*90,s=(i%2?1:-1),out=rng()
      if(u<5)continue
      // A boulder's whole footprint (up to 1.8 radii) keeps off the piste.
      const r=(.67+rng()*2.4)*big
      let x=c.center(u)+s*(c.half(u)+1.2+1.8*r+out*16)
      // Clear of the drag lift, the bottom station and the people at the piste side: further out.
      for(let x0=NaN;x0!==x;){
        x0=x
        if(drag&&u>drag.d0-5&&u<drag.d1+5&&Math.abs(x-drag.at(u))<5+1.8*r)x=drag.at(u)-6-1.8*r
        x=outward(keep,x,u,1.8*r+.4,s)
      }
      const shape=rng(),axis=rng()*PI,tone=rng()
      // Nor where the slope falls away from under it: a boulder sits .4 m deep, and a little more the bigger it is.
      if((c.route>6||c.line>2)&&abs(c.heightAt(x+r,u)-c.heightAt(x-r,u))>min(2*r,1.4+.28*r))continue
      // Not on the gondola's station pads or tower feet (gondola.js).
      if(gondolaClear(c,x,u,r,1.8*r+.4)||byCat(x,u,1.8*r))continue
      q.rocks.push({x,d:u,r,shape,axis,tone})
    }
    if(d<=c.length&&d+90>c.length)q.gantry=true
    if(d<0||d>60&&d<c.length-100&&rng()<.38){
      // Its nearest balcony corner about a metre off the piste: a rider has to
      // leave the run to meet it (the box in standing()).
      const u=d<0?36:d+26,scale=d<0?1.03:.95,s=d<0?-1:rng()<.5?1:-1
      let x=c.center(u)+s*(c.half(u)+1+chaletReach*scale)
      // Where the run bends under it, further out until no corner reaches the piste.
      for(let k=0;k<40&&onPiste(c,chaletBox(x,u,scale),s);k++)x+=s*.25
      // Not on a gondola station or up into the cabins passing over (gondola.js): corners and all.
      // Nor under the chairlift (lift-plan.js), its stations or its chairs.
      // On routes 7 to 11 and in solo free ski nor where a ridge or a gorge wall would leave it hanging or bury it (the first seven keep theirs).
      if(!gondolaClear(c,x,u,6.5*scale,5*scale)&&!underLift(c,x,u,chaletReach*scale+1)&&!byCat(x,u,5*scale)
          &&(!(c.m.id==='ildervale'||c.m.id==='sereclast')||!balconyOnStation(c,x,u,scale))
          &&(c.route<7&&c.line<3||[-4.3,-3,3,4.3].every(e=>abs(c.heightAt(x+e,u)-c.heightAt(x,u))<4)))q.chalets.push({x,d:u,y:c.heightAt(x,u)-.2,scale})
    }
    sections.push(q)
  }
  const base=sections.find(q=>q.gantry)
  if(base){
    const keptAtBase=[...standing(c,{sections:[base]}),...solidsOf(c)]
      .filter(o=>o.kind!=='rock'&&o.kind!=='pole').map(shape).filter(o=>o.d>c.length-15)
    const homes=finishVillage(c,(h,r)=>!underLift(c,h.x,h.d,r+1)&&!gondolaClear(c,h.x,h.d,h.h,r+1)&&
      (!drag||h.d-r>drag.d1+9)&&!keptAtBase.some(o=>contact(o,h.x,h.d,r+.45)))
    base.chalets.push(...homes)
    const boxes=homes.map(h=>shape(villageSolid(h,c.heightAt)))
    // The new house and its eaves replace a boulder only when they would
    // occupy the same snow. Keep the original scatter everywhere else.
    for(const q of sections)if(q.d+93>c.length)q.rocks=q.rocks.filter(k=>!boxes.some(o=>contact(o,k.x,k.d,1.92*k.r)))
  }
  const model=hutDesigns[c.m.id]
  if(model)placeLandmark(c,sections,keep,drag,model,byCat)
  placeBeside(c,sections,keep,drag)
  return {sections}
}
// What stands beside this piste and beside no other here (beside.js), from one of its named places to the next: off the
// piste, the lifts, the people and the other props, on ground level enough to carry it.
function placeBeside(c,sections,keep,drag){
  const rng=random(c.seed*3+17),taken=standing(c,{sections}).filter(p=>p.kind!=='rock'&&p.kind!=='pole').map(shape)
  // Twice as close together where few trees stand, and in a snowstorm, where one sees only what is near.
  const sparse=c.m.weather===3||c.look?.wood<.35?.5:1
  const place=(kind,from,end,pair)=>{
    const [step,near,far,wide,high]=things[kind]??crags[kind],gap=pair?step:step*sparse
    let last=null
    for(let d=from+(pair?0:gap*rng()),k=0;d<end;d+=pair?k%2*gap:gap*(far-near<.5?1:.7+.6*rng()),k++){
      const s=kind==='wire'||k%2?1:-1,size=wide<.4?1:.75+.5*rng(),r=max(.3,wide*size),x=c.center(d)+s*(c.half(d)+near+(pair?0:(far-near)*sparse*rng())+wide*(size-1)),foot=max(1,r)
      if(underLift(c,x,d,r+.4)||kept(keep,x,d,r+.6)||gondolaClear(c,x,d,high*size,r+.4)||drag&&d>drag.d0-5&&d<drag.d1+5&&abs(x-drag.at(d))<r+4.7)continue
      if([[1,0],[-1,0],[0,1],[0,-1]].some(([u,v])=>abs(c.heightAt(x+u*foot,d+v*foot)-c.heightAt(x,d))>(things[kind]?.[5]==='tree'?.65:.4)*foot+.3)||taken.some(o=>abs(o.d-d)<o.R+r+1&&contact(o,x,d,r+.5)))continue
      const o=things[kind]?{kind,x,d,size,a:far-near<.5?-s*.25:-s*(1.1+.5*rng()),next:null}:{x,d,r,shape:rng(),axis:rng()*PI,tone:rng(),tall:high}
      if(kind==='wire'&&last)last.next=o
      last=o
      for(const q of sections)q.rocks=q.rocks.filter(p=>Math.hypot(p.x-x,p.d-d)>1.8*p.r+r+.3)
      taken.push(shape({x,d,r}))
      const q=sections[Math.floor((d+28)/90)]
      ;(o.kind?q.beside??=[]:q.rocks).push(o)
    }
  }
  // First, in pairs along both edges, what shows from afar the one thing a piste is remembered by (solo-runs.js).
  for(const m of c.identity.marks||[])if(!fenceTop[m.kind])place(m.kind,m.a,m.b+1,true)
  c.look?.by?.forEach((names,i)=>{if(!i||c.sections[i])for(const kind of names)place(kind,i?c.sections[i].d:45,c.sections[i+1]?.d??c.length-60)})
}
// Footprint below head height of a baked figure (people.js), in its own
// frame: centre and half size across (x) and along (z).
const feet={}
function footprint(kind){
  if(feet[kind])return feet[kind]
  const {p}=people[kind],b=[Infinity,-Infinity,Infinity,-Infinity]
  for(let i=0;i<p.length;i+=3)if(p[i+1]<1900){
    b[0]=min(b[0],p[i]);b[1]=max(b[1],p[i]);b[2]=min(b[2],p[i+2]);b[3]=max(b[3],p[i+2])
  }
  return feet[kind]={cx:(b[0]+b[1])/2000,cz:(b[2]+b[3])/2000,hx:(b[1]-b[0])/2000,hz:(b[3]-b[2])/2000}
}
// A box prop from a footprint turned by ry (three.js rotation.y) at (x, d).
function placed(kind,x,d,ry,{cx,cz,hx,hz},h,s=1){
  const ca=cos(ry),sa=sin(ry)
  return {kind,x:x+s*(cx*ca+cz*sa),d:d+s*(cx*sa-cz*ca),hx:hx*s,hz:hz*s,a:ry,h:h*s}
}
// A line of netting as one thin box per span between posts; `inward`
// widens it toward the piste over the crash mattresses.
function spans(out,run,inward=0,hz=.07,h=1.86){
  const s=inward?Math.sign(run[0].x-run[0].c):0
  for(let i=0;i+1<run.length;i++){
    const p=run[i],q=run[i+1],dx=q.x-p.x,dd=q.d-p.d
    out.push({kind:'net',x:(p.x+q.x)/2-s*inward,d:(p.d+q.d)/2,hx:Math.hypot(dx,dd)/2+.04,hz,a:Math.atan2(dd,dx),h})
  }
}
// Everything solid the scenery stands on the run, as props for solids.js:
// the same plan Scenery draws from, the crowd spots and the forest.
export function propsOf(c,plan=sceneryPlan(c),trees=plantings(c,clearOf(c,plan))){
  const out=standing(c,plan)
  // The feet of both lifts, for a rider in the powder under them (offpiste.js).
  for(const p of [...liftPlan(c).nodes,...gondolaLine(c).towers])out.push({kind:'tower',x:p.x,d:p.d,r:.95,h:9})
  // The forest edge, trunk and lowest boughs. Glade trunks stay c.trees.
  for(const t of trees)if(!t.solid)out.push({kind:'tree',x:t.x,d:t.d,r:.34+.024*t.h,h:t.h})
  return out
}
// What the forest keeps out of: the bottom station and people (folk.js
// keepClear), every rigid prop of the plan and the start arch, posts and
// truss (signage.js), so no edge spruce grows through it.
export function clearOf(c,plan,keep=keepClear(c)){
  const a=arch(c),gate=[...a.posts.map(p=>({kind:'sign',x:p.x,d:p.d,r:p.r,h:a.top-p.y})),{kind:'sign',x:a.x,d:a.d,hx:a.w,hz:.3,h:a.top-a.g}]
  return {...keep,solids:standing(c,plan).filter(p=>p.kind!=='person'&&p.kind!=='pole').concat(gate).map(shape)}
}
function standing(c,plan){
  const out=[]
  for(const q of plan.sections){
    for(const p of q.poles)out.push({kind:'pole',x:p.x,d:p.d,r:.06,h:1.96})
    for(const p of q.lamps)out.push({kind:'tower',x:p.x,d:p.d,r:.12,h:8.6})
    const flat=run=>run.map(p=>({x:p.x,d:-p.z}))
    if(q.net)spans(out,flat(q.net))
    for(const run of q.rails??[])spans(out,flat(run),0,.07,fenceTop[c.look.fence])
    for(const [kind,run] of q.marks??[])spans(out,flat(run),0,.07,fenceTop[kind])
    for(const o of q.beside??[]){const [, , ,r,h,kind]=things[o.kind];if(kind)out.push({kind,x:o.x,d:o.d,r:r*o.size,h:h*o.size})}
    for(const run of q.bends)spans(out,run.map(p=>({x:p.x,d:p.d,c:c.center(p.d)})),.17,.2)
    for(const k of q.rocks){
      // Lump: jitter and joint cuts leave about .85 of the radius, scaled
      // across and along; it stands this far out of the snow.
      const w=.79+.38*k.tone,l=1.03+.51*(1-k.shape),h=-.39-.12*k.r+.8*k.r*(.53+.48*k.shape)*(k.tall??1)
      if(h>.25)out.push({kind:'rock',x:k.x,d:k.d,hx:.85*k.r*w,hz:.85*k.r*l,round:.85*k.r*min(w,l),a:k.axis,h})
      // and the broken-off chip beside some (boulder()).
      if(k.tone>.54)out.push({kind:'rock',x:k.x-.52*k.r,d:k.d-.87*k.r,r:.6*k.r,h:-.39+.38*k.r})
    }
    if(q.gantry){
      const d=c.length,w=c.half(d)+1.2
      for(const s of [-1,1])out.push({kind:'gantry',x:c.center(d)+s*w,d,hx:.41,hz:.4,h:9})
    }
    // Balconies and all: 7 by 6.9 m under the eaves, turned .29.
    for(const h of q.chalets)out.push(h.landmark?landmarkBox(c,h):h.tag?villageSolid(h,c.heightAt):chaletBox(h.x,h.d,h.scale))
  }
  const {spots,sign,hut,bench}=crowdSpots(c)
  for(const {kind,x,d,ry,shoe} of spots){
    if(kind==='groomer'||kind==='cannon'){
      const p=placed(kind==='groomer'?'machine':'cannon',x,d,ry,footprint(kind),kind==='groomer'?3.2:2.5)
      if(shoe&&c.mode==='free')p.h=shoe.y+3.2+Math.hypot(...shoe.lean)*1.7-c.heightAt(p.x,p.d)
      out.push(p)
    }
  }
  out.push({kind:'sign',x:sign.x,d:sign.d,hx:.9,hz:.1,a:sign.ry,h:2.35})
  out.push({kind:'building',x:hut.x,d:hut.d,hx:1.3,hz:1.2,a:hut.ry,h:2.9})
  out.push({kind:'sign',x:bench.x,d:bench.d,hx:1.05,hz:.25,a:bench.ry,h:.75})
  return out
}
// One section's props as one mesh, with where each stone, hut and pole lies in it.
export function bake(q,b,mat){
  const parts=b.parts
  if(!parts.length)return
  let start=0;q.stones=[];q.homes=[];q.trims=[];q.skirts=[];q.swaps=[];q.extras=b.extras
  for(const part of parts){
    const count=part.attributes.position.count
    if(part.userData.stone)q.stones.push({...part.userData.stone,start,count})
    if(part.userData.home)q.homes.push({...part.userData.home,start,count})
    if(part.userData.propFinish)q.trims.push([start,count,part.userData.propFinish])
    if(part.userData.furniture)q.swaps.push([start,count])
    if(part.userData.support)q.skirts.push({...part.userData.support,start})
    start+=count
  }
  q.mesh=b.mesh(q.g,mat)
  q.base=q.mesh.geometry
}
export class Scenery{
  constructor(parent,c,assets){
    this.root=group(parent)
    this.sections=[]
    this.scene=parent
    this.rearProps=[];this.rearTrees=[]
    this.rearHook=()=>this.retainRearDecor()
    const keep=keepClear(c),plan=sceneryPlan(c,keep)
    this.forest=new Forest(this.root,c,assets,clearOf(c,plan,keep))
    const mat=new T.MeshLambertMaterial({vertexColors:true})
    this.batchMaterial=mat
    this.course=c
    this.ground=drawnGround(c)
    const net={pos:[],uv:[],idx:[],u:0},beds=c.look?.stone||rocks[c.m.id]||rocks.vento,batch=[],ground=this.ground
    this.rocks=[]
    const trailCraft=fixedScreen()
    for(const q of plan.sections){
      const g=group(this.root),d=q.d
      const b=new Parts(),n0=net.idx.length
      batch.push(b)
      fencing(b,net,c,q)
      plainOnly(b,()=>dropFence(b,net,c,q.bends))
      for(const k of q.rocks){
        this.rocks.push({x:k.x,d:k.d,r:k.r})
        boulder(b,k.x,ground(k.x,-k.d)-.39-.12*k.r,-k.d,k.r,k,beds,c.wind)
      }
      for(const run of q.rails??[])drawFence(b,c.look.fence,run)
      for(const [kind,run] of q.marks??[])drawFence(b,kind,run)
      for(const o of q.beside??[]){
        if(trailCraft&&detailedTrailProp(o.kind))plainOnly(b,()=>drawBeside(b,o,ground),f=>craftTrailProp(f,o,ground))
        else drawBeside(b,o,ground)
      }
      if(q.gantry)gantry(b,c)
      for(const site of q.chalets){
        let h=site
        if(h.landmark){
          // Planned on the riding height; the piers are built down to the snow as drawn, at every corner.
          const {x,d,y,scale,yaw}=h,ca=cos(yaw),sa=sin(yaw),snow=(u,v)=>(ground(x+scale*(u*ca+v*sa),scale*(v*ca-u*sa)-d)-y)/scale
          h={...h,piers:h.piers.map(([u,v,foot,top])=>[u,v,min(foot,...[-.4,.4].flatMap(i=>[-.4,.4].map(j=>snow(u+i,v+j)))),top])}
          drawLandmark(b,h)
          const {base:[w,back,fore],deck:[,,z1],door}=hutDesigns[h.landmark]
          b.parts.at(-1).userData.home={kind:h.landmark,x:h.x,y:h.y,d:h.d,scale:h.scale,yaw:h.yaw,base:[w,back,fore,z1],door,geometry:()=>landmarkGeometry(h,true)}
        }
        else if(h.tag)drawVillageHome(b,h)
        else chalet(b,h.x,h.y,-h.d,ground,h.scale,huts[c.m.id])
      }
      this.sections.push({g,d,n0,n1:net.idx.length,plan:q})
    }
    // Everything a rider can run into, from the same plan (solids.js).
    c.solids=colliders(c,propsOf(c,plan,this.forest.sections.flatMap(q=>q.trees)),solidsOf(c))
    const folk=group(this.root),at=d=>batch[clamp(Math.floor((d+28)/90),0,batch.length-1)]
    crowd(at,c,ground)
    trampled(folk,c)
    this.sign=trailSign(at,folk,c,ground)
    this.signPlain=this.sign.material
    this.signs=new Signage(this.root,c)
    this.sections.forEach((q,i)=>bake(q,batch[i],mat))
    this.decorDetail=0
    this.seasonSites=seasonSites(c,this.sections.flatMap(q=>q.homes||[]),ground)
    this.season=new SeasonDecor(this.root)
    this.season.update({enabled:true,date:new Date(),sites:this.seasonSites})
    this.folk=folk
    if(net.idx.length){
      this.netMesh=netVeil(this.root,net)
      this.net=this.netMesh.geometry
      this.netPlain=this.netMesh.material
    }
    this.flags=[]
    for(const red of [false,true]){
      const parts=new Parts(),col=red?'#f43316':'#0066e3'
      // Paired fabric panels face the approaching rider. Open space between
      // the two poles is also the interval scored by the simulation.
      parts.block(slate,0,1.03,0,.058,2.43,.058)
       .block(col,0,1.15,0,.098,2.22,.095)
       .block(col,.94,1.07,0,.061,2.37,.06)
       .block(snow,0,2.11,0,.101,.112,.105)
       .block(col,.47,1.532,0,.964,.78,.054)
       .block(snow,.47,1.23,.03,.914,.065,.008)
       .bar(snow,.036,[.23,1.427,.04],[.49,1.731,.04])
       .bar(snow,.036,[.48,1.731,.04],[.744,1.427,.04])
      const geo=parts.geo()
      for(const gate of c.gates.filter(q=>q.red===red)){
        const g=group(this.root)
        for(const s of [-1,1]){
          const x=gate.x+s*gate.half
          const pole=put(g,geo,mat,x,c.heightAt(x,gate.d)-.032,-gate.d)
          pole.scale.x=s
        }
        this.flags.push({g,gate})
      }
    }
    const banner=canvasTexture(1024,180,(ctx,w,h)=>{
      ctx.fillStyle='#f7fcff'
      ctx.textAlign='center'
      ctx.font='italic 900 147px sans-serif'
      ctx.fillText('FINISH',w/2,145)
    })
    this.finish=put(this.root,new T.PlaneGeometry(8.9,1.45),new T.MeshBasicMaterial({map:banner,transparent:true,depthWrite:false}),c.center(c.length),c.middle(c.length)+5.91,-c.length+.34)
    this.finish.castShadow=false
    this.finishPlain=[this.finish.geometry,this.finish.material]
    this.length=c.length
  }
  setDecorDetail(tier){
    tier=clamp(tier|0,0,2)
    // For the lifts, whose own setDetail comes next and cannot tell High from Medium.
    this.course.decor=tier
    if(this.decorDetail===tier)return
    this.decorDetail=tier
    const hooks=this.scene.userData.drawHooks
    if(tier)hooks?.add(this.rearHook)
    else{
      hooks?.delete(this.rearHook)
      const hadRear=this.rearProps.length>0
      this.resetRearDecor()
      if(hadRear)this.netRange()
    }
    this.signs.setDecorDetail(tier)
    if(tier){
      if(!this.signDetail)this.signDetail=new T.MeshLambertMaterial({map:this.sign.userData.finishMap()})
      this.sign.material=this.signDetail
      if(!this.wordFine){
        // The finish's word lies in the folds of its cloth and moves with it.
        const [plane,ink]=this.finishPlain,m=ink.clone();swinging(m)
        this.wordFine=[finishWord(this.course,this.finish.position,8.9,1.45),m]
        this.gateFine={mat:wearMaterial(new T.MeshLambertMaterial({vertexColors:true})),forms:[gateForm(false),gateForm(true)]}
        ;[this.finish.geometry,this.finish.material]=this.wordFine
        for(const {g,gate} of this.flags)for(const p of g.children){p.userData.plain=[p.geometry,p.material];p.geometry=this.gateFine.forms[+gate.red];p.material=this.gateFine.mat}
      }
      if(this.netMesh){
        this.netDetail??=netMaterial(this.netPlain)
        this.netFine??=netForm(this.sections.map(q=>q.plan),this.course,this.ground)
        this.netMesh.material=this.netDetail
        this.netMesh.geometry=this.netFine.g
      }
    }else{
      this.sign.material=this.signPlain
      if(this.wordFine){
        ;[this.finish.geometry,this.finish.material]=this.finishPlain
        for(const {g} of this.flags)for(const p of g.children)[p.geometry,p.material]=p.userData.plain
        for(const o of [...this.wordFine,this.gateFine.mat,...this.gateFine.forms])o.dispose()
        this.wordFine=this.gateFine=null
      }
      if(this.signDetail){this.signDetail.map.dispose();this.signDetail.dispose();this.signDetail=null}
      if(this.netDetail){
        this.netMesh.material=this.netPlain
        this.netMesh.geometry=this.net
        this.netFine.g.dispose();this.netDetail.dispose();this.netFine=this.netDetail=null
      }
    }
    for(const q of this.sections){
      if(tier&&q.d<(this.lastD??0)+340&&q.d+90>(this.lastD??0)-18)this.showFractures(q,true)
      if(!tier)this.dropFractures(q)
    }
    if(!tier&&this.roughMaterial){
      this.roughMaterial.dispose()
      this.roughMaterial=null
    }
    if(!tier&&this.shadeMaterial){this.shadeMaterial.dispose();this.shadeMaterial=null}
    if(!tier&&this.trimMaterial){this.trimMaterial.dispose();this.trimMaterial=null}
    if(!tier&&this.homeMaterial){this.homeMaterial.dispose();this.homeMaterial=null}
    if(!tier&&this.skirtDepth){this.skirtDepth.dispose();this.skirtDepth=null}
  }
  showFractures(q,now=false){
    const near=this.rocksNear(q),close=this.homesNear(q,near),tier=this.decorDetail
    if(q.skinned&&(!q.fractured||q.rockTier===tier&&q.near===near&&q.close===close))return
    q.fine??=this.furnished(q)
    if(q.stones?.length||q.homes?.length){
      // On the run one rock is worked out a frame; what was drawn stays till all are done.
      if(!now&&this.carved)return
      this.carved=true
      if(q.job?.tier!==tier||q.job.near!==near||q.job.close!==close)q.job={tier,near,close,work:this.rework(q,tier,near,close)}
      let step
      do step=q.job.work.next()
      while(now&&!step.done)
      if(!step.done)return
      q.job=null
      this.clearRocks(q)
      q.fractured=q.mesh.geometry=step.value.geo
      q.rockTier=tier;q.near=near;q.close=close
      if(step.value.home)thriftyShadow(q.home=put(q.g,shadowList(step.value.home),this.homeMaterial??=homeMaterial(this.course)))
      if(step.value.shade){
        q.shade=put(q.g,step.value.shade,this.shadeMaterial??=shadeMaterial())
        q.shade.castShadow=q.shade.receiveShadow=false;q.shade.renderOrder=1
      }
    }
    if(q.fractured||q.trims?.length){
      if(!q.fractured)q.mesh.geometry=q.fine??q.base
      const g=q.mesh.geometry,a=new Uint8Array(g.attributes.position.count)
      for(const [start,count,finish] of q.trims)a.fill(finish,start,start+count)
      if(q.fine){
        const at=q.base.attributes.position.count,{propFinish:f,propAt:p}=q.fine.userData,own=new Float32Array(a.length*4)
        a.set(f,at);own.set(p,4*at);g.setAttribute('propAt',new T.BufferAttribute(own,4))
      }
      // Ground support is evaluated lazily on the actual High/Ultra path,
      // never at course load on Medium or Eco.
      const c=this.course
      const repaired=q.skirts.map(f=>{
        f.drop??=f.shape==='chalet'?groundSkirt(c,f.x,f.y,f.d,f.scale):
          abs(f.x-c.center(f.d))>c.half(f.d)+.24?clamp(f.y+.09-c.heightAt(f.x,f.d),0,.76):0
        return f
      }).filter(f=>f.drop>.08)
      for(const f of repaired)if(f.shape==='chalet')a.fill(propFinish.stone,f.start+f.first,f.start+f.first+f.count)
      // In a fractured section the old part vertices retain their original
      // addresses; appended rock vertices deliberately get no prop finish.
      g.setAttribute('propFinish',new T.BufferAttribute(a,1))
      // Keep the same original position/index/normal arrays and culling
      // policy; only tagged foundation vertices can move in the shaders.
      const skirts=new Float32Array(a.length)
      for(const f of repaired)for(const i of f.base)skirts[f.start+i]=f.drop
      g.setAttribute('foundationDrop',new T.BufferAttribute(skirts,1))
      if(repaired.length)q.mesh.customDepthMaterial=this.skirtDepth??=skirtMaterial(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}))
      q.mesh.material=q.fractured?
        (this.roughMaterial??=skirtMaterial(wearMaterial(rockMaterial(this.course,snow),sunShade(this.course).low))):
        (this.trimMaterial??=skirtMaterial(wearMaterial(new T.MeshLambertMaterial({vertexColors:true}),sunShade(this.course).low)))
      q.skinned=true
    }
  }
  // Near the rider the plain huts of a section make way for the ones with
  // grain, stone and ice; both stand in the same place (homestead.js).
  *rework(q,tier,near,close){
    const home=close?yield* homesteads(q.homes,this.course):null
    const plain=home?[...q.stones,...q.homes.map(h=>({start:h.start,count:h.count,lid:true}))]:q.stones
    return {...yield* brokenRocks(q.fine??q.base,plain,this.course,tier,near),home}
  }
  // The section's plain mesh with its poles, posts and mats left out and the close ones after the last vertex,
  // so that everything else keeps its place in it.
  furnished(q){
    const own=q.swaps?.length?pisteForm(q.plan,this.course,this.ground,q.extras):null
    if(!own)return null
    const {base}=q,n=base.attributes.position.count,gone=new Uint8Array(n),index=[],g=new T.BufferGeometry()
    for(const [start,count] of q.swaps)gone.fill(1,start,start+count)
    for(let i=0;i<base.index.count;i++)if(!gone[base.index.getX(i)])index.push(base.index.getX(i))
    for(const i of own.index.array)index.push(i+n)
    for(const k of ['position','normal','color']){const a=new Float32Array(3*(n+own.attributes[k].count));a.set(base.attributes[k].array);a.set(own.attributes[k].array,3*n);g.setAttribute(k,new T.BufferAttribute(a,3))}
    g.setIndex(index);g.userData={propFinish:own.attributes.propFinish.array,propAt:own.attributes.propAt.array}
    return g
  }
  clearRocks(q){
    q.fractured?.dispose();q.shade?.geometry.dispose();q.shade?.removeFromParent()
    q.home?.geometry.dispose();q.home?.removeFromParent()
    q.fractured=q.shade=q.home=null
  }
  // The section the rider is in and the next, with some slack so it never flickers.
  rocksNear(q){
    const d=this.lastD??0,slack=q.near?20:0
    return q.d-d<55+slack&&d-q.d-90<15+slack
  }
  // A hut's section goes with its rocks. One that holds only a parked machine would cost a mesh and its
  // shadow for that alone, so of those just the nearest is worked out.
  homesNear(q,near){
    if(!lone(q))return near&&q.homes.length>0
    const d=this.lastD??0,away=q=>min(...q.homes.map(h=>abs(h.d-d-16))),own=away(q)
    return own<34+(q.close?3:0)&&!this.sections.some(o=>o!==q&&lone(o)&&away(o)<own)
  }
  dropFractures(q){
    q.job=null
    q.fine?.dispose();q.fine=undefined
    if(!q.fractured&&!q.skinned)return
    q.mesh.geometry=q.base
    q.mesh.material=this.batchMaterial
    q.base.deleteAttribute('propFinish')
    q.base.deleteAttribute('foundationDrop')
    q.mesh.customDepthMaterial=undefined
    this.clearRocks(q)
    q.skinned=q.near=q.close=false
  }
  resetRearDecor(){
    const d=this.lastD??0
    for(const q of this.rearProps)q.g.visible=this.sectionVisible(q,d,this.quality)
    for(const f of this.rearTrees)f.g.visible=this.forest.sectionVisible(f,this.forest.lastD,this.forest.quality)
    this.rearProps.length=this.rearTrees.length=0
  }
  sectionVisible(q,d,quality){
    return q.d<d+(quality==='eco'?245:340)&&q.d+90>d-18
  }
  netRange(){
    if(!this.net)return
    let n0=Infinity,n1=0
    this.sections.forEach((q,i)=>{if(q.g.visible){const [a,b]=this.netFine?.ranges[i]??[q.n0,q.n1];n0=min(n0,a);n1=max(n1,b)}})
    this.netMesh.geometry.setDrawRange(min(n0,n1),max(0,n1-n0))
  }
  retainRearDecor(){
    const hadRear=this.rearProps.length>0
    this.resetRearDecor()
    for(const q of rearTerrainSections(this.scene)||[]){
      // The scenery and forest use the same 90 m cells as terrain.
      const i=(q.d+28)/90,p=this.sections[i],f=this.forest.sections[i]
      if(p&&!p.g.visible){p.g.visible=true;this.showFractures(p);this.rearProps.push(p)}
      if(f&&!f.g.visible){f.g.visible=true;this.rearTrees.push(f)}
    }
    if(hadRear||this.rearProps.length)this.netRange()
  }
  update(d,flags=true,t=0,quality='high'){
    const ball=new T.Sphere(),spot=vec()
    if(this.rearProps.length||this.rearTrees.length)this.resetRearDecor()
    this.lastD=d;this.quality=quality;this.carved=false
    this.forest.update(t,d,quality)
    clothClock.value=t
    // The netting is one mesh for the whole run; only the stretch whose poles and snow are drawn is shown.
    for(const q of this.sections){
      if(q.g.visible=this.sectionVisible(q,d,quality)){
        if(this.decorDetail)this.showFractures(q)
        // After dark only the huts still ahead throw a shadow, and none next to a close cannon: those draws pay for the lamplight.
        if(q.home){
          const near=!this.evening||!this.sections.some(o=>o.home&&lone(o)&&o.d+90>d-18)
          this.box??=shadowBox(this.scene)
          q.home.castShadow=near&&q.homes.some(h=>!(this.evening&&(machine(h)||h.d<d-10))&&(!this.box||this.box.intersectsSphere(ball.set(spot.set(h.x,h.y+2,-h.d),h.kind==='chalet'?10:7))))
        }
      }else if((q.fractured||q.skinned)&&(q.d<d-270||q.d>d+520))this.dropFractures(q)
    }
    // A lit tree in December, pumpkins in the last week of October: by the date of the device.
    if(this.seasonQuality!==quality)this.season.update({enabled:true,date:new Date(),quality:this.seasonQuality=quality,sites:this.seasonSites})
    // Night, and the last lift of a day.
    if(!this.evening&&this.decorDetail&&lamps(this.course)>=.9)this.root.add(this.evening=evening(this.course,this.sections.flatMap(q=>q.homes),this.sections.flatMap(q=>q.plan.lamps)))
    if(this.evening){this.evening.visible=this.decorDetail>0;this.evening.userData.reach(d);this.evening.material.uniforms.time.value=t}
    this.netRange()
    for(const {g,gate} of this.flags)g.visible=flags&&gate.d>d-12&&gate.d<d+(quality==='eco'?186:260)
    this.finish.visible=d>this.length-(quality==='eco'?208:300)
  }
  dispose(){
    this.setDecorDetail(0)
    // The active canopy owns a shader-uniform texture and parks its plain meshes off-tree.
    this.forest.dispose()
    disposeTree(this.root)
  }
}
// Register the three extra IDs before a Chairlift constructs its rideable fleet.
// The original nine keep their existing cabin colours in both fleet types.
Object.assign(liveries,expansionLiveries)
export function gondola(body='#ef3617'){
  const b=new Parts()
  b.bar(iron,.041,[.12,-.05,0],[.12,-.76,0])
    .bar(iron,.05,[.12,-.76,0],[0,-1.19,0])
    .block(iron,0,0,0,.38,.18,.42)
    .block(slate,0,-1.27,0,1.87,.22,1.89,.14)
    .block(snow,0,-1.155,0,1.92,.122,1.93,.075)
    .block(body,0,-2.25,0,1.92,1.96,1.9,.36)
    .block(glass,0,-2.062,0,1.939,1.15,1.927,.168)
    .block(iron,0,-3.165,0,1.74,.18,1.71,.067)
    .block(snow,0,-2.69,0,1.953,.049,1.922,.015)
  for(const s of [-1,1]){
    b.block(iron,0,-2.073,s*.967,.061,1.203,.05)
     .block(body,s*.963,-2.077,0,.048,1.204,.07)
     .block('#62829f',0,-1.68,s*.959,1.52,.071,.02)
     .block('#66839b',s*.968,-1.68,0,.018,.071,1.54)
  }
  return b.geo()
}
export class Lift{
  constructor(parent,c){
    this.root=group(parent)
    this.chairs=new Chairlift(parent,c)
    this.groups=[]
    const mat=new T.MeshLambertMaterial({vertexColors:true}),b=new Parts()
    // A cable crossing the summit followed by a long chair line beside the piste.
    const start=vec(-69,c.middle(87)+21,-87),end=vec(51,20.25,7)
    const sample=t=>start.clone().lerp(end,t).add(vec(0,-5.41*sin(t*PI),0))
    const cross=vec(.618,0,-.786)
    for(const sign of [-1,1]){
      const path=[]
      for(let i=0;i<17;i++)path.push(sample(i/16).addScaledVector(cross,sign*2.76))
      b.line(iron,.038,...path)
    }
    const post=(b,p)=>{
      const bottom=c.heightAt(p.x,-p.z)
      b.bar(slate,.56,[p.x,bottom-3,p.z],p.toArray(),.275,9)
      b.bar(iron,.27,p.clone().addScaledVector(cross,-3.3).toArray(),p.clone().addScaledVector(cross,3.3).toArray())
    }
    for(const p of [start,end])post(b,p)
    this.wires=b.mesh(this.root,mat);this.ends=[start,end];this.post=post
    // The smaller summit crossing uses baked colours. Share one geometry
    // per paint, keeping the original single red mesh on the older peaks.
    const palette=expansionLiveries[c.m.id],base=gondola(palette?.[0]),accent=palette?gondola(palette[1]):base
    for(let i=0;i<8;i++){
      const m=put(this.root,i%4===3?accent:base,mat)
      m.rotation.y=.904
      this.groups.push({m,i})
    }
    this.plain={geometry:this.wires.geometry,material:mat}
    this.sample=sample
    this.cross=cross
    // Who is on the hill near d (solids.js), everyone whatever the detail
    // (the crowd draws all those near the camera). The skiers and the walker
    // go by the run clock the rider ticks with: the same people at the same
    // run time on every device and every attempt; update() puts the drawn
    // crowd on that clock. The drag-lift queue keeps to its hangers.
    // Asked from a rider's own tick (solids.js hands the rider over), the
    // skiers near them answer first (folk.js heed): they move over, and one
    // who is run into (c.knock, from solids.js meet) stumbles or goes down.
    this.course=c
    const crowd=this.chairs.crowd.plan
    c.people=this.people=(d0,d1,run,r)=>{
      const t=this.t||0
      if(run==null)return folkAt(c,t,d0,d1,2,crowd.shift||0)
      this.run=run
      if(r)heed(c,run,r)
      return folkAt(c,t,d0,d1,2,run+onHill-t)
    }
    c.knock=this.knock=(i,r,nx,nd,w)=>knock(c,i,r,nx,nd,w)
  }
  // High and Ultra: the big gondola's own cabins, all eight in one draw and
  // their glass in another, and its towers in the draw the two posts had.
  near(){
    const c=this.course,b=new Crafted(),turn={value:0},ry=.904,line={ox:-sin(ry),od:cos(ry)},shell=cabinShell(),glass=cabinGlass()
    for(const sign of [-1,1])b.line(iron,.038,...Array.from({length:17},(_,i)=>this.sample(i/16).addScaledVector(this.cross,sign*2.76)))
    // Most of these posts end inside the hill. Only one that stands clear of the snow is worth a tower.
    const tall=p=>p.y-c.heightAt(p.x,-p.z)>2.5
    for(const p of this.ends)if(!tall(p))this.post(b,p)
    for(const g of b.parts)for(const k of ['craft','craftAt'])g.attributes[k].array.fill(0)
    this.ends.forEach((p,i)=>{if(tall(p))closeTower(b,line,{x:p.x,y:p.y,d:-p.z,ground:c.heightAt(p.x,-p.z)},i+1,c.seed+i*13,latticed.has(c.m.id),2.76)})
    const load=new T.InstancedBufferAttribute(new Float32Array(24),3),cloth=(expansionLiveries[c.m.id]??['#ef3617','#ef3617']).map(v=>new T.Color(v))
    for(const g of [shell,glass])g.setAttribute('cabinLoad',load)
    const cabins=new T.InstancedMesh(shell,cabinPaint(true),8),panes=new T.InstancedMesh(glass,closeGlass(c),8)
    panes.instanceMatrix=cabins.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Culled cabin by cabin in draw(), against the frame's own camera.
    cabins.frustumCulled=panes.frustumCulled=false
    this.hooks=this.root.parent?.userData.drawHooks;this.hook=(r,scene,cam)=>this.draw(cam);this.hooks?.add(this.hook)
    // Three seats of the six are ever taken here, and nobody inside shows in the shadow.
    const slot=shell.attributes.cabinSlot,upTo=n=>{let k=0;while(k<shell.index.count&&slot.getX(shell.index.getX(k))<=n)k++;return k},body=upTo(0),taken=upTo(3)
    shell.setDrawRange(0,taken)
    cabins.onBeforeShadow=()=>shell.setDrawRange(0,body);cabins.onAfterShadow=()=>shell.setDrawRange(0,taken)
    cabins.castShadow=true
    this.root.add(cabins,panes)
    return {geometry:wheelBatch(b),material:craftedWheels(homeMaterial(c),turn,{value:180},vec(cos(ry),0,-sin(ry))),cabins,panes,turn,cloth,load}
  }
  // The cabins in view of `cam` (none given: all of them).
  draw(cam){
    if(!(this.course.decor>0)||!this.root.visible)return
    const {cabins,panes,cloth,load}=this.close,seen=cam&&new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)),ball=new T.Sphere(vec(),2.3)
    this.box??=shadowBox(this.root.parent)
    let k=0,shade=!this.box
    for(const {m,i} of this.groups){
      ball.center.copy(m.position).y-=2.1
      if(seen&&!seen.intersectsSphere(ball))continue
      shade||=this.box.intersectsSphere(ball)
      cabins.setMatrixAt(k,m.matrix);cabins.setColorAt(k,cloth[+(i%4===3)]);load.setXYZ(k++,i*3%4,0,0)
    }
    cabins.count=panes.count=k;cabins.castShadow=shade
    cabins.instanceMatrix.needsUpdate=cabins.instanceColor.needsUpdate=load.needsUpdate=true
  }
  update(t,d,air=t,scene=null){
    // A tick since the last frame: the skiers on the piste are where the
    // rider met them. Between runs they carry on from there.
    if(this.run!==this.ran){this.ran=this.run;this.chairs.crowd.plan.shift=this.run+onHill-t}
    this.t=t
    this.chairs.update(t,d,air,scene)
    this.root.visible=d<100
    if(d>=100)return
    const near=this.course.decor>0?this.close??=this.near():null,{geometry,material}=near??this.plain
    Object.assign(this.wires,{geometry,material})
    if(this.close){this.close.cabins.visible=this.close.panes.visible=!!near;this.close.turn.value=t*.6}
    for(const {m,i} of this.groups){
      const side=i%2===0?1:-1
      const phase=(i*.125+.155+t*.022*side%1+1)%1
      m.position.copy(this.sample(phase)).addScaledVector(this.cross,side*2.76)
      m.rotation.z=.021*sin(t*.95+i)
      m.visible=!near
      if(near)m.updateMatrix()
    }
    if(near)this.draw(null)
  }
  dispose(){
    this.hooks?.delete(this.hook)
    if(this.course.people===this.people)delete this.course.people
    if(this.course.knock===this.knock)delete this.course.knock
    this.chairs.dispose();for(const k of [this.plain,this.close])if(k){k.geometry.dispose();k.material.dispose()};disposeTree(this.root)
  }
}
lend({crowdSpots,sceneryPlan,clearOf,propsOf,plantings,hutDesigns})
