// The cabin the player rides in, close up (High and Ultra): what gondola-view.js
// interior() draws plainly below. Same room, same door, same seats; origin at the grip.
import * as T from 'three'
import {vec} from './mesh.js'
import {smooth} from './trails.js'
import {makeDeck} from './rider.js'
import {Crafted,METAL,RUBBER,VINYL,CHART,GRILLE,homeMaterial} from './homestead.js'
const {sin,abs,min,max,PI}=Math
const wall='#c9d0d5',post='#59646d',steel='#a9b3ba',black='#1b2025',blue='#28577a',E=.93
// Corners and the space under the benches get less light: painted in, the ride has no shadows of its own.
const shadeAt=(x,y,z)=>(.58+.42*smooth(-3.1,-2.5,y))*(.80+.20*smooth(0,.22,min(E-abs(x),E-abs(z))))*(1-.16*smooth(-1.7,-1.25,y))*(1-.30*smooth(-2.62,-2.72,y)*smooth(.42,.6,abs(z)))
function shaded(g){
  const p=g.attributes.position,c=g.attributes.color
  for(let i=0;i<p.count;i++){const k=shadeAt(p.getX(i),p.getY(i),p.getZ(i));c.setXYZ(i,c.getX(i)*k,c.getY(i)*k,c.getZ(i)*k)}
  return g
}
// One place to sit: foam that gives in the middle and is drawn in at the seams. `up` is its thickness.
function pad(w,up,d,sag){
  const g=new T.BoxGeometry(w,up,d,8,1,6),p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const u=p.getX(i)/(w/2),v=p.getZ(i)/(d/2)
    if(p.getY(i)>0)p.setY(i,up/2-sag*(1-u*u)*(1-v*v)-.03*max(abs(u)**8,abs(v)**8))
  }
  g.computeVertexNormals()
  return g
}
const screw=(b,x,y,z,turn)=>b.add(new T.CylinderGeometry(.009,.009,.008,6).rotateX(turn?0:PI/2).rotateZ(turn?PI/2:0),steel,x,y,z)
// `seated` false: nobody on the front bench, nothing of theirs in the rack (two friends share the back one).
export function cabinInside(rider,seated=true){
  const b=new Crafted(),{pants,deck}=rider.colors,as=(finish,draw)=>{b.made=finish;draw();b.made=0}
  // A ribbed rubber floor up to the walls and over the sill of the door.
  as(RUBBER,()=>b.add(new T.BoxGeometry(1.9,.06,1.9,10,1,10),'#30363c',.015,-3.1,0))
  b.as(METAL,steel,.945,-3.066,0,.07,.012,.92)
  for(const s of [-1,1]){
    // Lined ends: a pressed panel, a rubbing strip along the floor, an aluminium sill.
    b.block(wall,0,-2.86,s*(E+.012),1.9,.52,.03).block(black,0,-3.03,s*(E-.012),1.86,.09,.02)
    b.as(METAL,steel,0,-2.602,s*(E-.02),1.86,.03,.075)
    b.block(wall,0,-1.38,s*(E+.005),1.9,.24,.03).as(RUBBER,black,0,-1.505,s*(E+.004),1.82,.022,.035).as(RUBBER,black,0,-2.578,s*(E+.012),1.82,.022,.03)
    b.block(wall,s*(E+.005),-1.38,0,.03,.24,1.9).as(RUBBER,black,s*(E+.004),-1.505,0,.035,.022,1.82)
    // Round posts at the corners with the gasket of each pane beside them; slim ones between.
    for(const t of [-1,1]){
      b.bar(post,.038,[s*.912,-3.08,t*.912],[s*.912,-1.27,t*.912],.038,12)
      b.as(RUBBER,black,s*.868,-2.04,t*.945,.02,1.08,.02).as(RUBBER,black,s*.945,-2.04,t*.868,.02,1.08,.02)
    }
    b.bar(post,.021,[0,-2.6,s*.93],[0,-1.49,s*.93],.021,8)
    for(const x of [-.75,-.25,.25,.75]){screw(b,x,-1.42,s*(E-.012),false);screw(b,x,-2.98,s*(E-.024),false)}
    // Benches: a steel box, a rounded front edge, three seats and three backs with a seam between.
    b.block('#46525c',0,-2.87,s*.725,1.78,.46,.36).as(METAL,steel,0,-3.0,s*.543,1.76,.05,.012)
    for(const x of [-.6,0,.6])as(VINYL,()=>{
      b.add(pad(.585,.11,.46,.022),blue,x,-2.585,s*.70)
      b.add(pad(.585,.075,.31,.014).rotateX(-s*PI/2),blue,x,-2.36,s*.895)
    })
    b.block(black,0,-2.40,s*.943,1.79,.38,.012)
    b.bar(black,.011,[-.89,-2.625,s*.468],[.89,-2.625,s*.468],.011,6)
    // Rails to hold on to, on brackets, over each bench.
    b.made=METAL;b.bar(steel,.014,[-.72,-1.47,s*.72],[.72,-1.47,s*.72],.014,8)
    for(const x of [-.6,.6])b.bar(steel,.010,[x,-1.47,s*.72],[x,-1.3,s*.72],.010,6)
    b.made=0
    // The ceiling round its skylight, with a rounded frame.
    b.block('#dfe4e6',s*.605,-1.285,0,.68,.03,1.9).block('#dfe4e6',0,-1.285,s*.605,.54,.03,.68)
    b.bar(post,.014,[-.28,-1.298,s*.28],[.28,-1.298,s*.28],.014,6).bar(post,.014,[s*.28,-1.298,-.28],[s*.28,-1.298,.28],.014,6)
  }
  // The side with the ski rack behind it.
  b.block(wall,-E-.012,-2.86,0,.03,.52,1.9).block(black,-E+.012,-3.03,0,.02,.09,1.86).as(METAL,steel,-E+.02,-2.602,0,.075,.03,1.86).as(RUBBER,black,-E-.012,-2.578,0,.03,.022,1.82)
  b.bar(post,.021,[-.93,-2.6,0],[-.93,-1.49,0],.021,8)
  // Either side of the door: jamb panels, and the track it runs in.
  for(const s of [-1,1])b.block(wall,E+.012,-2.86,s*.70,.03,.52,.48).block(black,E-.012,-3.03,s*.70,.02,.09,.46).bar(post,.026,[.93,-3.07,s*.47],[.93,-1.49,s*.47],.026,8).as(METAL,steel,E-.02,-2.602,s*.70,.075,.03,.44)
  b.as(METAL,steel,E-.035,-1.475,0,.05,.045,1.82)
  // Two light strips, vents, a speaker, the button to call the station.
  for(const s of [-1,1]){b.block('#8d989f',s*.72,-1.306,0,.13,.016,1.0).block('#fff3d2',s*.72,-1.316,0,.09,.012,.94);for(let k=0;k<5;k++)b.block('#4a545c',-.1+k*.05,-1.302,s*.72,.018,.006,.2)}
  b.as(GRILLE,'#39434b',.915,-1.385,-.70,.012,.13,.22)
  b.block('#dadfe2',.90,-1.72,-.905,.10,.17,.05,.012).add(new T.CylinderGeometry(.021,.021,.02,12).rotateX(PI/2),'#c8281c',.90,-1.75,-.872).block('#333b41',.90,-1.685,-.879,.06,.045,.006)
  // The piste map on the panel over the bench opposite, screwed on under plastic.
  const map=new T.PlaneGeometry(1.72,1.08),q=map.attributes.position,n=q.count,spot=new Float32Array(n*3),own=new Float32Array(n*3)
  for(let i=0;i<n;i++){spot[i*3]=q.getX(i);spot[i*3+1]=q.getY(i);own[i*3]=CHART;own[i*3+1]=.4}
  map.setAttribute('craftAt',new T.BufferAttribute(spot,3)).setAttribute('craft',new T.BufferAttribute(own,3)).scale(.19,.185,1)
  b.add(map,'#ffffff',.42,-1.385,-E+.017).block(steel,.42,-1.385,-E+.012,.346,.218,.006)
  // The hanger and the grip on the rope, through the skylight.
  b.made=METAL;b.bar('#39454e',.041,[.12,-.05,0],[.12,-.76,0],.041,8).bar('#39454e',.05,[.12,-.76,0],[0,-1.19,0],.05,8).block('#39454e',0,0,0,.38,.18,.42).block('#5b666e',0,-1.2,0,1.0,.06,.24);b.made=0
  if(!seated)return shaded(b.geo())
  // Your own legs off the bench: thighs, knees and boots with their buckles.
  for(const s of [-1,1]){
    const x=-.3+s*.12
    b.line(pants,.082,vec(x,-2.47,.70),vec(x,-2.455,.46),vec(x+s*.012,-2.475,.26),vec(x+s*.014,-2.54,.175),vec(x+s*.012,-2.70,.15),vec(x+s*.01,-2.84,.14))
    b.bar(pants,.092,[x+s*.01,-2.80,.142],[x+s*.01,-2.89,.135],.10,12)
    b.block(black,x+s*.01,-2.95,.12,.115,.19,.15,.03).block(black,x+s*.01,-3.02,.05,.115,.10,.30,.03).block('#3a434a',x+s*.01,-3.06,.05,.10,.025,.31)
    for(const [y,z] of [[-2.90,.04],[-2.955,.035],[-2.985,-.02]])b.as(METAL,steel,x+s*.01,y,z,.10,.016,.014)
  }
  // Your skis or board in the rack outside, tips up, bindings away from the glass.
  if(rider.board)b.add(makeDeck(.308,1.63,true,deck).rotateX(PI/2).rotateY(-PI/2),null,-1.03,-2.3,-.66)
  else for(const e of [-.05,.05])b.add(makeDeck(.129,1.85,false,deck).rotateX(PI/2).rotateY(-PI/2),null,-1.05,-2.25,-.66+e*1.6)
  return shaded(b.geo())
}
// The resort's finishes lay snow on whatever faces up; in here only the floor has any, off people's boots.
export function cabinLining(course){
  const m=homeMaterial(course),outdoors=m.onBeforeCompile,key=m.customProgramCacheKey?.()
  m.onBeforeCompile=(s,r)=>{outdoors(s,r);s.vertexShader=s.vertexShader.replace('vFacing=normal;','vFacing=position.y>-3.06?vec3(normal.x,min(normal.y,.3),normal.z):normal;')}
  m.customProgramCacheKey=()=>'indoors'+key
  return m
}
// One leaf of the door, seen from inside; its glass is the plain cabin's.
export function cabinLeaf(paint){
  const b=new Crafted()
  b.block(paint,.012,-2.84,0,.02,.52,.448).block(wall,-.022,-2.835,0,.03,.53,.449).block(black,-.036,-3.02,0,.012,.10,.42)
  b.as(METAL,steel,-.02,-2.575,0,.05,.03,.45).as(RUBBER,black,-.004,-2.29,.219,.036,1.58,.014)
  b.bar(post,.016,[0,-2.58,-.213],[0,-1.5,-.213],.016,8).as(RUBBER,black,0,-1.505,0,.03,.022,.43)
  b.made=METAL;b.bar(steel,.011,[-.055,-2.42,.17],[-.055,-2.08,.17],.011,8);for(const y of [-2.42,-2.08])b.bar(steel,.009,[-.055,y,.17],[-.005,y,.17],.009,6);b.made=0
  return b.geo()
}
