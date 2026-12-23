// The gondola drawn: its stations, towers, rope and cabins (one batched
// mesh and one instanced draw), the cabin the player rides seen from
// inside, and the ride itself (world.js gondolaFrame). Where the line runs
// and how a cabin moves are in gondola.js.
import * as T from 'three'
import {vec,group,Parts,put,disposeTree,canvasTexture,PI} from './mesh.js'
import {stationSkier,carryHeight,carryingDoorU,Platforms,skiRoom} from './station-queue.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {clamp,mix,smooth,damp} from './trails.js'
import {gondolaLine,cabinAt,heading,gauge,hang,wheel,mouth,length,through,speed} from './gondola.js'
import {gondolaStairs,stairWidth} from './gondola-stairs.js'
import {seatPassenger,seatCrew} from './cabin-passengers.js'
import {cabinInside,cabinLining,cabinLeaf} from './cabin-inside.js'
import {glazing,wornPanel,stationForm,pylonForm,wheelCarriage,latticed} from './winter-buildings.js'
import {ropeWheel,wheelAt,wheelBatch,craftedWheels,shadowList,nearPieces} from './chairlift-finish.js'
import {Crafted,lamps,drawnGround,homeMaterial,drift,trodden,CONCRETE,METAL,PAINT,SLUSH} from './homestead.js'
import {random} from './trails.js'
import {publicQueue,trafficCrossing,trafficRange} from './station-traffic.js'
const {sin,cos,abs,min,max,atan2,hypot}=Math
const red='#ef3617',iron='#253647',slate='#495967',snow='#edf3ff',glass='#283c4e',steel='#415768',dark='#1e2d3e',zinc='#98a4ae',teal='#186680',concrete='#8191a2',rubber='#2a3440',plate='#f4c417',orange='#ed5421',seat='#27455e'

// A skin over rounded-rectangle sections stacked in y. rows: [y, inset from the
// cabin's outline], bottom to top; cap: -1 closes the bottom, 1 the top;
// inside: faces inward. One row and a cap is a flat lid.
const A=.96,B=.95,R=.3
function skin(b,color,rows,cap=0,inside=false,splitDoor=false){
  const pos=[],nor=[],idx=[],n=16,N=rows.length
  for(let i=0;i<N;i++){
    const [y,e]=rows[i],lo=rows[max(0,i-1)],hi=rows[min(N-1,i+1)],rad=max(R-e,0)
    // The wall's slope here, for the normal: up the rows, how far the outline moves in.
    const dy=hi[0]-lo[0],de=hi[1]-lo[1],l=hypot(dy,de)||1,out=N>1?dy/l:0,up=N>1?de/l:cap
    for(let k=0;k<4;k++)for(let j=0;j<4;j++){
      const t=(k+j/3)*PI/2,m=(k+.5)*PI/2,cx=cos(t),cz=sin(t)
      pos.push(Math.sign(cos(m))*(A-e-rad)+rad*cx,y,Math.sign(sin(m))*(B-e-rad)+rad*cz)
      inside?nor.push(-cx*out,-up,-cz*out):nor.push(cx*out,up,cz*out)
    }
  }
  const tri=(p,q,r)=>inside?idx.push(p,r,q):idx.push(p,q,r)
  for(let i=0;i<N-1;i++)for(let j=0;j<n;j++){
    const p=i*n+j,q=i*n+(j+1)%n
    if(splitDoor&&j===n-1){
      // Split the flat +x side at its centre. Door windows and their paint
      // telescope into the two jambs, rather than revealing an unbroken tub.
      const pair=[]
      for(const index of [p,p+n])for(const side of [-1,1]){
        pair.push(pos.length/3)
        pos.push(pos[index*3],pos[index*3+1],side*.002)
        nor.push(nor[index*3],nor[index*3+1],nor[index*3+2])
      }
      const [m,M,t,T]=pair
      tri(p,p+n,m);tri(m,p+n,t);tri(M,T,q);tri(q,T,q+n)
    }else{tri(p,p+n,q);tri(q,p+n,q+n)}
  }
  if(cap){
    const i=cap>0?N-1:0,c=pos.length/3
    pos.push(0,rows[i][0],0);nor.push(0,inside?-cap:cap,0)
    for(let j=0;j<n;j++){const p=i*n+j,q=i*n+(j+1)%n;cap>0?tri(c,q,p):tri(c,p,q)}
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(nor,3))
  return b.add(g,color)
}
// A cabin from outside: an eight-seat cabin with rounded corners and glass
// all round over a painted tub, its double doors and step on the +x side
// (the outside of the loop, toward the platforms), a ski rack on the other,
// two benches and a few passengers inside, and on the roof the suspension
// beam, the hanger arm bowed out round the tower sheaves and the grip.
// Origin at the grip on the rope, +z the way it goes. fine=false is the
// light shell for the lowest detail: dark glass with nothing behind it, no skis, rollers or trim.
const sill=-2.62,head=-1.52,frame='#18222c',roofGrey='#c3ccd4',lining='#39424c'
// Only the centre edge on the door side moves. All instances use the same
// vertices, with each cabin's own opening taken from its station clock.
function withDoorSlides(g){
  const p=g.attributes.position,weight=new Int8Array(p.count)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(x>A-.045&&y>=-3.102&&y<=head+.025&&Math.abs(z)<.06)weight[i]=Math.sign(z)
  }
  g.setAttribute('cabinSlide',new T.Int8BufferAttribute(weight,1))
  return g
}
// How close a cabin shows its people's faces, in metres.
const besideReach=28
const reached=new T.Frustum(),sunward=new T.Matrix4()
export function cabinShell(fine=true,close=false){
  const b=new Parts()
  b.block(iron,.02,.02,0,.3,.15,.44).block(dark,0,-.07,0,.12,.07,.3)
   .bar(iron,.045,[.12,-.03,0],[.3,-.22,0],.045,5).bar(iron,.05,[.3,-.78,0],[.3,-.22,0],.045,5).bar(iron,.055,[0,-1.08,0],[.3,-.78,0],.05,5)
   .block(iron,0,-1.1,0,.16,.1,1.24)
  for(const z of [-.55,.55]){
    b.block(iron,0,-1.16,z,.44,.06,.08)
    if(fine){
      b.add(new T.CylinderGeometry(.075,.075,.07,8).rotateZ(PI/2),zinc,.02,.13,z*.5)
      for(const x of [-.19,.19])b.add(new T.CylinderGeometry(.045,.045,.1,6),rubber,x,-1.2,z)
    }
  }
  // The tub: a dark chassis tucked under, the painted body up to the window sill, its lining and the floor.
  skin(b,iron,[[-3.26,.2],[-3.2,.07],[-3.1,0]],-1)
  skin(b,red,[[-3.1,0],[sill,0]],0,false,true)
  if(fine){
    skin(b,lining,[[-3.1,.03],[sill,.03]],0,true,true)
    skin(b,'#2c3138',[[-3.1,.03]],1)
    skin(b,'#aeb7bf',[[head,.02]],-1)
  }else skin(b,glass,[[sill,.012],[head,.012]],0,false,true)
  // The roof: a painted fascia over the windows, a pale crowned top, the ceiling under it.
  skin(b,red,[[head,0],[-1.4,0]])
  skin(b,roofGrey,[[-1.4,0],[-1.3,.04],[-1.23,.15],[-1.2,.34]],1)
  if(fine){
    // A pale stripe round the body, the rubber round the glass, and what snow stays on a moving roof.
    skin(b,snow,[[-2.79,-.006],[-2.72,-.006]],0,false,true)
    skin(b,frame,[[sill-.03,-.008],[sill+.02,-.008]],0,false,true)
    skin(b,frame,[[head-.02,-.008],[head+.03,-.008]])
    skin(b,snow,[[-1.232,.14],[-1.2,.2],[-1.172,.4]],1)
  }
  // Slim pillars where the flat sides end (the corners are glass), one more on the rack side.
  const mid=(sill+head)/2,h=head-sill
  for(const s of [-1,1]){
    for(const x of [-.64,.64])b.block(frame,x,mid,s*(B+.002),.06,h,.03)
    b.block(frame,-A-.002,mid,s*.63,.03,h,.06).block(frame,A+.004,mid,s*.63,.035,h,.06)
    // Meeting stiles slide with the two halves of the body and glass.
    b.block(frame,A+.016,-2.31,s*.014,.036,1.57,.022)
    if(fine)b.block(frame,A+.014,-2.86,s*.612,.034,.52,.022)
  }
  b.block(frame,-A-.002,mid,0,.03,h,.05)
   // The door's track over the windows, its guide under the leaves, and the step.
   .block(zinc,A+.03,-1.47,0,.05,.07,1.5).block(zinc,A+.02,-3.14,0,.04,.04,1.4)
   .block(zinc,A+.09,-3.2,0,.2,.045,1.25)
  if(fine)b.block(rubber,A+.09,-3.172,0,.17,.012,1.2)
  // Fixed rack and benches are shared; its six ski pairs and the cabin's
  // six seats share slot numbers. The instance supplies the group count.
  for(const y of [-2.95,-2.0]){
    b.block(zinc,-A-.07,y,0,.05,.05,1.3)
    if(fine)for(const z of [-.6,.6])b.block(zinc,-A-.03,y,z,.08,.04,.04)
  }
  if(fine){
    b.block(zinc,-A-.1,-3.1,0,.13,.035,1.3)
    for(const s of [-1,1])b.block(seat,0,-2.85,s*.62,1.6,.5,.42).block('#2b5f86',0,-2.42,s*.84,1.6,.42,.07)
  }
  if(close)cabinTrim(b)
  const mark=(from,slot)=>{
    for(const g of b.parts.slice(from))g.setAttribute('cabinSlot',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(slot),1))
  }
  mark(0,0)
  const skis=['#427189','#916237','#32645f','#635a83','#66773d','#4f6175']
  for(let i=0;i<6;i++){
    const z=-.52+i*.19,start=b.parts.length
    for(const e of [-.033,.033])b.block(skis[i],-A-.115,-2.28,z+e,.014,1.53+.042*(i%3),.052)
    if(fine)seatPassenger(b,i,false,close)
    mark(start,i+1)
  }
  return withDoorSlides(b.geo())
}
// What only shows from a few metres: gaskets, handles, rivets, roof ribs, the
// dampers under the hanger and rime where the air packs it.
function cabinTrim(b){
  const nut=(x,y,z)=>b.add(new T.CylinderGeometry(.017,.017,.02,6).rotateZ(PI/2),'#c3ccd4',x,y,z)
  for(const s of [-1,1]){
    // Door handle, its kick strip, hinge covers and the lamp beside it.
    b.bar('#d2d8dc',.011,[A+.05,-2.52,s*.042],[A+.05,-2.12,s*.042],.011,6)
    b.block('#8d989f',A+.006,-2.99,s*.30,.012,.17,.5).block(rubber,A+.034,-2.31,s*.010,.012,1.5,.012)
    b.block('#ffcf80',A+.02,-1.44,s*.78,.03,.05,.09)
    // Folded roof ribs and their snow, end rails, bumper with its bolts.
    b.block('#aab4bc',s*.42,-1.192,0,.03,.03,1.35).block('#edf3ff',s*.63,-1.215,.1*s,.26,.09,.9,.04)
    b.block('#39434c',0,-3.13,s*(B+.012),1.36,.075,.04).block('#aeb7bf',0,-2.60,s*(B+.012),1.5,.02,.02)
    for(const x of [-.6,-.2,.2,.6])b.add(new T.CylinderGeometry(.018,.018,.018,6).rotateX(PI/2),'#c3ccd4',x,-3.13,s*(B+.036))
    // Air intakes low on the ends, louvred.
    for(let k=0;k<4;k++)b.block('#20272e',0,-2.98+k*.035,s*(B+.004),.42,.014,.012)
    b.bar('#59656f',.035,[s*.19,-1.24,-.36],[s*.05,-1.08,-.1],.03,7).bar('#59656f',.035,[s*.19,-1.24,.36],[s*.05,-1.08,.1],.03,7)
    for(const z of [-.55,.55])nut(s*.23,-1.16,z)
    b.block('#edf3ff',s*.1,-1.045,s*.3,.13,.03,.5,.01)
  }
  // A hazard band on the grip, its spring and opening lever.
  b.block(plate,.02,.03,.226,.2,.07,.01).block(plate,.02,.03,-.226,.2,.07,.01)
  b.add(new T.CylinderGeometry(.04,.04,.3,8).rotateX(PI/2),'#a3adb4',-.16,.06,0).bar('#a3adb4',.016,[-.1,.04,.1],[-.3,.16,.18],.016,5)
  b.add(new T.CylinderGeometry(.045,.045,.04,8).rotateZ(PI/2),'#a3adb4',-.3,.165,.18)
}
// The glass all round a cabin, drawn over the shell where there is detail to spare.
export function cabinGlass(){return withDoorSlides(skin(new Parts(),'#101c26',[[sill,.012],[head,.012]],0,false,true).geo())}

// Cabin body colours [main, second livery] per resort.
export const liveries={vento:[red,'#f4f1ea'],arolla:['#1f5fbf',red],kestrel:['#2a7d6f','#f0b323'],asahi:['#f4f1ea',red],lumiere:['#f0b323','#1f5fbf'],
  boreal:['#8a1f2c','#d8dde2'],tasman:['#1f5fbf','#f4f1ea'],cairn:['#2a7d6f',red],condor:[orange,'#253647']}
// The shell's red body panels take the cabin's own colour (instanceColor); every other part keeps its paint.
// Change groups only around a station's turnaround. Through passengers
// are unusual on the downhill leg. No random state or extra draw calls.
export function cabinGroup(line,tau,id){
  const phase=((tau%line.cycle)+line.cycle)%line.cycle
  const lap=Math.floor((tau+through*.5)/line.cycle)
  const up=phase<line.rope+through*.5||phase>=2*line.rope+through*1.5
  const seed=(Math.imul(id+17,1103515245)^Math.imul(lap+99,12372)^(up?8917:2445))>>>0
  const mix=Math.imul(seed^(seed>>>16),0x45d9f3b)>>>0
  const count=up?mix%7:[0,0,0,0,0,0,1,2][mix%8]
  return {count,variant:(mix>>>8)%6}
}
function slideShader(shader){
  return shader.replace('#include <common>',`#include <common>
attribute vec3 cabinLoad;
attribute float cabinSlide;`).replace('#include <begin_vertex>',`#include <begin_vertex>
transformed.z+=0.53*cabinSlide*cabinLoad.z;`)
}
// `close`: scratches, road-grey spray low down and a sheen of sky on the paint.
export function cabinPaint(close=false){
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
attribute float cabinSlot;
float occupantRank(){return mod(cabinSlot-1.0+cabinLoad.y,6.0);}
`).replace('#include <begin_vertex>',`#include <begin_vertex>
if(cabinSlot>0.5&&occupantRank()>=cabinLoad.x)transformed=vec3(0.0);
`).replace('#include <color_vertex>',`#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
  if(cabinSlot<0.5){
    vColor.rgb=color.r>.5&&color.g<.08&&color.b<.05?instanceColor.rgb:color.rgb;
  }else{
    vColor.rgb=color.rgb * mix(vec3(0.86,1.0,1.08),vec3(1.12,0.90,0.78),cabinLoad.y/5.0);
  }
#endif`)
    s.vertexShader=slideShader(s.vertexShader)
    if(close){
      s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec4 vTub;').replace('#include <begin_vertex>','#include <begin_vertex>\nvTub=vec4(position,cabinSlot>.5?0.:1.);')
      s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vTub;'+scuffs).replace('#include <color_fragment>',`#include <color_fragment>
      if(vTub.w>.5){
        vec2 p=vec2(vTub.x+vTub.z,vTub.y);float close=1.-smoothstep(9.,30.,vViewPosition.z);
        float spray=smoothstep(-2.75,-3.25,vTub.y)*(.35+.65*cn(p*vec2(5.,9.)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.43,.46),spray*.45);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.5+.10,scuff(p)*.35*close);
        diffuseColor.rgb*=.90+.16*cn(vec2(p.x*9.,p.y*1.1));
      }`)
    }
  }
  mat.customProgramCacheKey=()=>'cabinpaint-seated-passengers'+(close?'-close':'')
  return mat
}
// Hairlines left by ski edges, mostly along, some across.
const scuffs=`
float ch(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*17.);}
float cn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ch(i),ch(i+vec2(1.,0.)),f.x),mix(ch(i+vec2(0.,1.)),ch(i+1.),f.x),f.y);}
float scuff(vec2 p){
  float s=0.;
  for(int i=0;i<3;i++){
    float k=float(i),a=.10+k*.23;vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*p+k*7.3,c=floor(q*vec2(2.2,5.));
    float y=fract(q.y*5.)-.2-.6*ch(c+k),x=abs(fract(q.x*2.2)-.5);
    s+=smoothstep(.018,.0,abs(y+.10*(fract(q.x*2.2)-.5)))*step(.70,ch(c.yx+k*3.))*smoothstep(.45,.1,x)*(.3+.7*ch(c+k*5.));
  }
  return min(s,1.);
}`
// Glass that carries the sky, a line of far peaks and the snow below in it,
// scratched, and rimed in the corners. One look for outside and inside.
function fairGlass(mat,c,inside=false){
  const night=c.m.weather===5?1:(lamps(c)-.2)*.8,tone=(a,b)=>({value:new T.Color(a).lerp(new T.Color(b),night)})
  const sky={paneSky:tone('#6f9fd0','#040a16'),paneLow:tone('#d5e2ef','#1c2a44')}
  mat.onBeforeCompile=s=>{
    if(!inside)s.vertexShader=slideShader(s.vertexShader)
    Object.assign(s.uniforms,sky)
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vPane;').replace('#include <begin_vertex>','#include <begin_vertex>\nvPane=position;')
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 paneSky,paneLow;\nvarying vec3 vPane;'+scuffs).replace('#include <opaque_fragment>',`{
      vec3 e=normalize(vViewPosition),r=inverseTransformDirection(reflect(-e,normal),viewMatrix);
      float az=atan(r.x,r.z)*3.,peaks=.07+.13*cn(vec2(az,1.))+.06*cn(vec2(az*3.7,5.)),near=1.-smoothstep(6.,26.,vViewPosition.z);
      vec3 seen=mix(paneLow,paneSky,smoothstep(peaks,.75,r.y));
      if(r.y<peaks)seen=mix(paneLow*.62,paneLow*.95,cn(vec2(az*5.,r.y*22.)));
      if(r.y<0.)seen=paneLow*.92;
      float glance=${inside?'.03+.35':'.10+.84'}*pow(1.-abs(dot(e,normal)),${inside?'4.':'2.4'});
      vec2 p=vec2(vPane.x+vPane.z,vPane.y);float line=scuff(p)*near,edge=min(vPane.y+2.62,-1.52-vPane.y);
      float rime=smoothstep(.62,.95,cn(p*vec2(7.,6.))*.55+smoothstep(${inside?'.12':'.20'},.0,edge)*.62);
      outgoingLight=mix(outgoingLight*${inside?'1.':'.55'},seen,glance);
      diffuseColor.a=max(diffuseColor.a,mix(diffuseColor.a,.92,glance*${inside?'.45':'.8'}));
      vec3 white=paneLow*.92;float mark=max(line*${inside?'.30':'.42'},rime*.55);
      outgoingLight=mix(outgoingLight,white,mark);diffuseColor.a=mix(diffuseColor.a,.9,mark);
    }
    #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey=()=>'cabinglass-fair'+(inside?'-inside':'')
  return mat
}
export const closeGlass=c=>fairGlass(new T.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.42,shininess:160,specular:new T.Color('#dfeaf2'),depthWrite:false}),c)
// The station at one end of the line: a level deck on a concrete pad, a
// platform on each side, the bullwheel and its drive, the grip rails and the
// rows of tyres that slow and launch the cabins, all under a shallow vaulted
// roof on steel frames with its load of snow, a glazed back wall, glazing
// under the eaves and the resort's name over the mouth. The sides stay open
// to the platforms and the mouth to the line, as they always were.
// Each resort paints its stations its own colour too, so no two mountains start the same.
export const trims={vento:teal,arolla:'#8f2a22',kestrel:'#2f5d3a',asahi:'#39424d',lumiere:'#b97a1a',boreal:'#22324a',tasman:'#c4532b',cairn:'#5a4a8a',condor:'#8a5a2b'}
const pane='#1b2a38',pale='#d5dde4',tyre='#1b1f24'
// b takes what every level draws, d the detail the lowest level leaves out; names collects the sign faces.
// Atlas rows: mountain name on the mouth; the lower entrance and upper
// exit on the side facing the piste. All signs share the original draw.
function signFace(w,h,yaw,x,y,z,row){
  const g=new T.PlaneGeometry(w,h).rotateY(yaw).translate(x,y,z),uv=g.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setY(i,(2-row+uv.getY(i))/3)
  return g
}
// Small fitted public stair, outside the same entrance. Feet and the
// geometry share the same tread heights. Rails are welded into the station
// vertex-colour batch: no separate draw, animation or collision changes.
function publicStair(b,course,line,st,positionU){
  const {snow,treads,lip,base,l0,lEnd}=gondolaStairs(course,line,st)
  const y=h=>h-st.y,lo=y(treads[0].y),hi=y(treads[1].y),startZ=positionU(lip.u)
  const mid=(l0+lEnd)/2,shape=new T.Shape()
  shape.moveTo(l0,y(base));shape.lineTo(lEnd,y(base));shape.lineTo(lEnd,lo)
  shape.lineTo(mid,lo);shape.lineTo(mid,hi);shape.lineTo(l0,hi);shape.closePath()
  b.add(new T.ExtrudeGeometry(shape,{depth:stairWidth,bevelEnabled:false}),slate,0,0,startZ-stairWidth/2)
  for(const [i,l] of [lEnd,mid].entries()){
    b.add(new T.PlaneGeometry(.045,stairWidth-.16).rotateX(-PI/2),plate,l-.04,i?hi+.004:lo+.004,startZ)
  }
  // Four rings per handrail: stand up from the footing, follow the slope,
  // then disappear into the deck. The joints and tops shade as round steel.
  const path=[
    [6.646,lo-.04],[6.646,y(snow.y)+1.14],[6.146,y(lip.y)+1.026],[6.146,.027]
  ]
  for(const side of [-1,1]){
    const verts=[],tri=[],z=startZ+side*(stairWidth/2+.021),N=5,r=.038
    for(let k=0;k<path.length;k++){
      const [x,Y]=path[k],previous=path[max(k-1,0)],next=path[min(k+1,path.length-1)]
      const tangent=atan2(next[1]-previous[1],next[0]-previous[0])
      for(let j=0;j<N;j++){
        const a=2*PI*j/N
        verts.push(x-r*cos(a)*sin(tangent),Y+r*cos(a)*cos(tangent),z+r*sin(a))
        if(k){
          const w=k*N+j,v=k*N+(j+1)%N
          tri.push(w-N,v-N,w,v-N,v,w)
        }
      }
    }
    const g=new T.BufferGeometry().setIndex(tri).setAttribute('position',new T.Float32BufferAttribute(verts,3))
    g.computeVertexNormals();b.add(g,zinc)
  }
}
// One continuous snow skin follows the old vault. Irregular drifts stay
// inside its previous snow footprint, and thicken near the crown instead
// of covering the eave. Side skirts close the visible overhang.
function stationSnow(Wr,L,mid,arc){
  const p=[],i=[],color=[],N=9,M=4,base=new T.Color(snow)
  for(let x=0;x<N;x++)for(let z=0;z<M;z++){
    const u=2*x/(N-1)-1,v=z/(M-1)*2-1,edge=x===0||x===N-1
    const xx=(x===0?-Wr+.9:x===N-1?Wr-.9:Wr*u)
    const wave=.5+.5*sin(z*1.5+x*.71)
    const zz=mid+v*(L/2+(edge?.54:.69)-.085*wave)
    const yy=arc(xx)+(edge?.145:.244)+.08*wave-.03*abs(v)
    p.push(xx,yy,zz)
    base.clone().multiplyScalar(.952+.062*wave-.042*abs(v)).toArray(color,color.length)
  }
  const quad=(a,b,c,d)=>i.push(a,b,d,b,c,d)
  for(let x=0;x<N-1;x++)for(let z=0;z<M-1;z++){
    const a=x*M+z
    quad(a,a+1,a+M+1,a+M)
  }
  const edge=[]
  for(let z=M-1;z>=0;z--)edge.push(z)
  for(let x=1;x<N;x++)edge.push(x*M)
  for(let z=1;z<M;z++)edge.push((N-1)*M+z)
  for(let x=N-2;x>0;x--)edge.push(x*M+M-1)
  for(const a of edge){
    const x=p[a*3]
    p.push(x,arc(x)+.043,p[a*3+2])
    base.clone().multiplyScalar(.88).toArray(color,color.length)
  }
  for(let k=0;k<edge.length;k++){
    const next=(k+1)%edge.length
    quad(edge[k],edge[next],N*M+next,N*M+k)
  }
  const g=new T.BufferGeometry().setIndex(i).setAttribute('position',new T.Float32BufferAttribute(p,3))
    .setAttribute('color',new T.Float32BufferAttribute(color,3))
  g.computeVertexNormals()
  return g
}
function station(b,d,line,st,teal,names,queue,index,course){
  const dir=st.dir,y0=st.y,top=y0+hang,R=wheel,G=gauge/2
  const ry=atan2(-line.ox,line.od),q=new Parts(),f=new Parts(),at=line.at(st.s)
  // Station frame: x across (toward the piste), z along, the wheel at the origin and the line toward -dir*z.
  const Z=u=>-dir*u,blk=(c,x,y,u,w,h,len,r=0,rz=0,P=q)=>P.block(c,x,y-y0,Z(u),w,h,len,r,0,0,rz,1)
  const fine=(c,x,y,u,w,h,len,rz=0)=>blk(c,x,y,u,w,h,len,0,rz,f)
  const u0=-R-2,u1=mouth+.5,mid=(u0+u1)/2,L=u1-u0,W=2*G+6.4
  blk(concrete,0,y0-1.6,mid,W,3.2,L)
  fine('#6c7c8e',0,y0-.13,mid,W+.1,.22,L+.1)
  // Platforms either side, their yellow edges, and the low island round the drive.
  for(const s of [-1,1]){
    blk(rubber,s*(G+1.75),y0+.02,mid+1,2.6,.05,L-2.5)
    blk(plate,s*(G+.5),y0+.035,mid+1,.12,.02,L-2.5)
    // Grip rails, from the wheel out to the mouth, and the tyres that take a cabin between creep and rope speed.
    blk(steel,s*G,top+.12,mouth/2,.1,.16,mouth)
    blk(dark,s*G,top+.36,mouth/2+3,.18,.28,mouth-6)
    for(let u=6.6;u<mouth-.3;u+=.75)f.add(new T.CylinderGeometry(.17,.17,.13,6,1,true).rotateZ(PI/2),tyre,s*G,top+.27-y0,Z(u))
  }
  blk(concrete,0,y0+.35,mid+.5,2*G-2.6,.7,L-4)
  // The bullwheel (a rim, six spokes and a hub cap under its disc) and the drive housing over it, with its vents.
  q.add(new T.CylinderGeometry(R+.06,R+.06,.22,28),'#2a2f36',0,top+.05-y0,0)
   .add(new T.CylinderGeometry(.6,.6,.9,12),steel,0,top+.6-y0,0)
  f.add(new T.CylinderGeometry(R+.1,R+.1,.32,28,1,true),'#3a424c',0,top+.05-y0,0)
   .add(new T.CylinderGeometry(.5,.5,.14,12),plate,0,top-.13-y0,0)
  for(let k=0;k<6;k++){const a=k*PI/3;f.block(steel,cos(a)*R/2,top-.11-y0,sin(a)*R/2,R,.1,.16,0,0,-a)}
  // The drive case already has flat folded steel sides. Long corner
  // chamfers are enough here instead of a fully subdivided rounded box.
  const drive=new T.Shape(),corners=[[-1.3,-.25],[-1.2,-.35],[1.2,-.35],[1.3,-.25],[1.3,.25],[1.2,.35],[-1.2,.35],[-1.3,.25]]
  for(const [i,[x,y]] of corners.entries())i?drive.lineTo(x,y):drive.moveTo(x,y)
  drive.closePath()
  q.add(new T.ExtrudeGeometry(drive,{depth:3.2,bevelEnabled:false}),teal,0,top+1.32-y0,Z(-.2)-1.6)
  for(const s of [-1,1])for(const k of [-1,0,1])fine(dark,s*1.31,top+1.32,-.2+k*.85,.03,.4,.5)
  // Rail round the wheel.
  // A constant-radius semicircular rail needs no interpolating spline or
  // doubled path subdivisions. Keep the same twelve arcs and smooth normals.
  const rail=new T.TorusGeometry(G,.07,4,12,PI).rotateX(dir*PI/2)
  q.add(rail,steel,0,top+.12-y0,0)
  // The roof: a shallow vault of eight panels from eave to eave, overhanging the pad all round.
  // Its crown and snow stay under hang+2.65, which the summit gondola's cabins are checked against.
  const Wr=W/2+.9,crown=top+2.22,eave=top+1.55,arc=x=>crown-(crown-eave)*(x/Wr)**2,ends=[u0+.15,u1-.1]
  const frames=[u0+.3,mid,u1-.3],side=W/2-.15
  q.add(stationSnow(Wr,L,Z(mid),x=>arc(x)-y0),null)
  for(let i=0;i<8;i++){
    const xa=-Wr+i*Wr/4,xb=xa+Wr/4,x=(xa+xb)/2,y=(arc(xa)+arc(xb))/2,len=hypot(xb-xa,arc(xb)-arc(xa))+.03,tilt=atan2(arc(xb)-arc(xa),xb-xa)
    blk(teal,x,y,mid,len,.14,L+1.6,0,tilt)
    // A deep painted band under the roof at each end, and a rafter over each pair of columns.
    for(const u of ends)blk(teal,x,y-.3,u,len,.46,.3,0,tilt)
    for(const u of frames)fine(steel,x,y-.19,u,len,.24,.16,tilt)
    if(i%2)fine(steel,xa,arc(xa)-.15,mid,.1,.12,L+1.2)
  }
  for(const s of [-1,1]){
    blk(dark,s*Wr,eave-.03,mid,.1,.24,L+1.64)
    const yt=arc(side)-.07
    for(const u of frames){
      blk(steel,s*side,(y0+yt)/2,u,.22,yt-y0,.22)
      fine('#6c7c8e',s*side,y0+.12,u,.5,.24,.5)
    }
    // Glazing under the eaves, over a beam well above head height: the platforms stay open.
    blk(steel,s*side,y0+3.5,mid,.16,.2,L-.6)
    const paneH=yt-y0-3.6,y=3.6+paneH/2,run=(L-.6)/6
    // Backing reads as the interior face; glass catches the overcast on
    // the outside, with a few occupied bays glowing softly from below.
    blk(pane,s*side,y0+y,mid,.06,paneH,L-.6)
    for(let i=0;i<6;i++){
      const u=u0+.3+run*(i+.5),lit=i===1||i===4
      glazing(q,s*(side+.035),y,Z(u),run-.065,paneH-.06,s*PI/2,lit,i)
      fine('#7b8b93',s*side,y0+y,u+run*.5,.1,paneH,.07)
    }
    // Fixtures under the eaves and their softer pool on the ceiling. All
    // lighting is painted into geometry, with no lights or shadow casters.
    for(const u of [2,8,15]){
      fine('#ffefc3',s*(G+1.6),arc(G+1.6)-.2,u,.18,.06,1.3)
      fine('#a08a62',s*(G+1.6),arc(G+1.6)-.19,u,.64,.015,1.50)
    }
  }
  // The back wall: a painted panel, a band of glass, cladding up to the roof; the control cabinet and its stop button inside.
  wornPanel(q,teal,0,.55,Z(ends[0]),W,1.1,.3,dir)
  blk(pane,0,y0+2.05,ends[0],W,1.9,.08)
  for(let k=0;k<6;k++){
    const x=(k-2.5)*W/6,yt=arc(x)-.3,lit=k===1||k===2
    blk(pale,x,(y0+3+yt)/2,ends[0],W/6,yt-y0-3,.12)
    glazing(q,x,2.05,Z(ends[0]-.061),W/6-.066,1.83,dir>0?0:PI,lit,k)
    glazing(f,x,2.05,Z(ends[0]+.061),W/6-.066,1.83,dir>0?PI:0,lit,k)
  }
  for(let k=1;k<6;k++)fine('#7b8b93',(k-3)*W/6,y0+2.05,ends[0],.09,1.9,.16)
  fine(steel,0,y0+3.02,ends[0],W,.1,.2)
  fine('#3b3f46',-W/2+1.3,y0+1.6,u0+.44,.7,1,.26)
  fine('#d42a22',-W/2+1.3,y0+1.85,u0+.59,.1,.1,.05)
  // The mouth: a beam over the cabins, cladding up to the roof, and the sign board with the resort's name.
  blk(steel,0,top+1.15,ends[1],W+.2,.2,.3)
  for(let k=0;k<6;k++){const x=(k-2.5)*W/6,h=arc(x)-.3-top-1.25;if(h>.05)blk(pale,x,top+1.25+h/2,ends[1],W/6,h,.12)}
  blk('#f6f8fb',0,top+1.5,u1+.08,4.3,.5,.05)
  blk(teal,0,top+1.27,u1+.1,4.3,.06,.03)
  const place=g=>g.rotateY(ry).translate(at.x,y0,-at.d)
  names.push(place(signFace(4.1,.4,dir>0?PI:0,0,top+1.52-y0,Z(u1+.112),0)))
  // Walk directly through the portal at u=3. Its gateposts and short queue
  // stand to either side, never between the skier and the cabin.
  const gate=3,face=W/2-.03
  publicStair(q,course,line,st,Z)
  for(const u of [gate-1.65,gate+1.65]){
    blk(steel,face,y0+1.22,u,.19,2.44,.19)
    blk('#ffe6a3',face+.102,y0+1.75,u,.035,.82,.085)
  }
  blk(teal,face+.06,y0+2.61,gate,.32,.56,3.57)
  blk('#fff4d3',face+.07,y0+2.325,gate,.3,.035,3.28)
  // The simplified level omits atlas lettering, but keeps a high-contrast
  // chevron over the boarding steps or an outward mark for the summit exit.
  for(const k of [-1,1]){
    const summit=st.dir>0
    const arrow=new T.PlaneGeometry(.286,.074).rotateY(PI/2).rotateX((summit?1:-1)*k*PI/5)
    q.add(arrow,'#fff0b5',face+.248,2.61+(summit?k*.073:0),Z(gate)+(summit?0:k*.105))
  }
  names.push(place(signFace(3.40,.46,PI/2,face+.264,2.61,Z(gate),st.dir<0?1:2)))
  // The deck is level. Painted thresholds stay flush and lights are
  // painted strips, not dynamic lights with another shadow pass.
  blk(plate,face-.32,y0+.055,gate,.16,.016,2.7)
  waiting(b,q,line,st,queue,index)
  d.add(f.geo(),null,at.x,y0,-at.d,0,ry,0)
}
// The passengers on a platform, in with whatever `q` holds, into the batch b.
// The one who walks to a cabin comes last and is tagged for the shader.
function waiting(b,q,line,st,queue,index){
  const dir=st.dir,ry=atan2(-line.ox,line.od),at=line.at(st.s),Z=u=>-dir*u
  for(const {u,l,style,size,yaw} of queue.still)q.add(stationSkier(style).scale(size,size,size),null,l,.052,Z(u),0,dir<0?yaw:PI-yaw)
  const {head}=queue,walker=stationSkier(head.style,true),mask=walker.attributes.queueBoot,count=mask.count
  q.add(walker,null,head.l,.052,Z(head.u),0,head.yaw)
  const batch=q.geo(),rig=new Float32Array(batch.attributes.position.count*2),first=batch.attributes.position.count-count
  for(let i=0;i<count;i++){rig[(first+i)*2]=index+1;rig[(first+i)*2+1]=mask.getX(i)}
  b.add(batch,null,at.x,st.y,-at.d,0,ry,0)
  batch.setAttribute('queueRig',new T.BufferAttribute(rig,2))
}
// The same station from close by (winter-buildings.js), and the snow that has
// drifted against its pad and been trodden up to its stair.
function closeStation(o,line,st,paint,index,course,ground){
  const dir=st.dir,W=gauge+6.4,u0=-wheel-2,u1=mouth+.5,gate=3,rng=random(course.seed+index*31),at=line.at(st.s),q=new Crafted({[slate]:CONCRETE,[zinc]:METAL})
  q.add(stationForm({W,L:u1-u0,mid:(u0+u1)/2,u0,u1,dir,hang,wheel,half:gauge/2,mouth,paint,gate,seed:course.seed+index*7}),null)
  skiRoom(q,dir,paint)
  publicStair(q,course,line,st,u=>-dir*u)
  o.add(q.geo(),null,at.x,st.y,-at.d,0,atan2(-line.ox,line.od),0)
  const place=(l,u)=>{const p=line.at(st.s+dir*u,l);return [p.x,-p.d]},half=W/2
  const lay=(l0,a,l1,e,nl,nu,high,wide,n=1)=>{for(let k=0;k<n;k++)drift(o,place,ground,l0+(l1-l0)*k/n,a+(e-a)*k/n,l0+(l1-l0)*(k+1)/n,a+(e-a)*(k+1)/n,nl,nu,rng,high,wide)}
  lay(-half,u0,-half,u1,-1,0,.42,1.2,3);lay(half,u0,half,gate-1.6,1,0,.22,.45,2);lay(half,gate+1.6,half,u1,1,0,.22,.45,4)
  lay(-half,u0,half*.25,u0,0,-1,.55,1.4,2)
  const steps=[[half+.55,gate],[half+1.7,gate+.1],[half+3.1,gate-.2],[half+4.6,gate+.2]].map(([l,u])=>place(l,u))
  const clear=(x,z)=>max(-1e9,min(x,course.center(-z)-course.half(-z)-.75))
  // Only as far as the snow is flat enough to have kept it.
  let n=1
  while(n<steps.length&&abs(ground(...steps[n])-ground(...steps[n-1]))<.5*hypot(steps[n][0]-steps[n-1][0],steps[n][1]-steps[n-1][1]))n++
  steps.length=n
  if(n>2&&steps.every(([x,z])=>x<course.center(-z)-course.half(-z)-.3))trodden(o,steps,ground,1.15,clear,SLUSH)
}
// The resort's name for the sign boards, in its own paint.
function nameBoard(c,paint){
  // Three sign faces fit in fewer texels than the previous single 1024×100 sign.
  return canvasTexture(512,192,g=>{
    g.scale(.5,.5)
    const w=1024,row=128
    g.fillStyle='#f6f8fb';g.fillRect(0,0,w,row)
    g.fillStyle='#16222e';g.textBaseline='middle';g.textAlign='left'
    g.font='bold 78px sans-serif';g.fillText(c.m.name.toUpperCase(),28,row/2+4,w*.62)
    g.fillStyle=paint;g.textAlign='right';g.font='bold 54px sans-serif';g.fillText('GONDOLA',w-28,row/2+4)
    for(const [i,label,bay] of [[1,'BOARD  /  '+(c.map&&c.lift.T.d>99?'TOP':'SUMMIT'),'01'],[2,'EXIT  /  PISTES','02']]){
      const y=i*row
      g.fillStyle=paint;g.fillRect(0,y,w,row)
      g.fillStyle='#fff0b5';g.fillRect(5,y+5,158,row-10)
      g.fillStyle='#172937';g.textAlign='center';g.font='bold 78px sans-serif';g.fillText(bay,84,y+row*.52)
      g.fillStyle='#fffdf4';g.textAlign='left';g.fillText(label,197,y+row*.52,w-218)
    }
  })
}
function footing(){
  const face=new T.Shape(),a=.95,k=a-.06
  for(const [i,[x,z]] of [[-a,-k],[-k,-a],[k,-a],[a,-k],[a,k],[k,a],[-k,a],[-a,k]].entries())i?face.lineTo(x,z):face.moveTo(x,z)
  face.closePath()
  return new T.ExtrudeGeometry(face,{depth:3.4,bevelEnabled:false}).rotateX(-PI/2)
}
// A tower: a tapered steel column on a footing, a crossarm with a railed
// catwalk, and a train of four sheaves under each rope; its number plate.
function tower(b,line,t,n){
  const ry=atan2(-line.ox,line.od),q=new Parts(),h=t.y-t.ground,G=gauge/2,wheelG=new T.CylinderGeometry(.24,.24,.09,8).rotateZ(PI/2)
  // The footing goes down three metres, so on a steep bank its downhill side still meets the snow.
  // This nearly buried footing is concrete with straight chamfered
  // corners, not a curved surface. Build it with a single extrusion
  // inside the prior 1.9 x 1.9 x 3.4 m envelope.
  q.add(footing(),concrete,0,-3,0)
   .bar(zinc,.55,[0,0,0],[0,h-1.1,0],.36,10)
   .block(zinc,0,h-.95,0,2*G+1.6,.42,.5)
   .block(steel,0,h-.68,.42,2*G+1.4,.05,.05).block(steel,0,h-.68,-.42,2*G+1.4,.05,.05)
   .block(dark,.6,h/2,0,.05,h-2.4,.32)
   .block(plate,0,2.6,.5,.55,.42,.16).block(plate,0,2.6,-.5,.55,.42,.16)
  for(const s of [-1,1]){
    q.block(steel,s*G,h-.5,0,.14,.16,3.4)
     .bar(zinc,.12,[s*G,h-.85,0],[s*G,h-.55,0],.1,6)
    for(const z of [-1.2,-.4,.4,1.2])q.add(wheelG.clone(),'#22272d',s*G,h-.24,z)
  }
  wheelG.dispose()
  // The tower's number, as bars on the plate (1, 2 or 3 strokes).
  for(let k=0;k<n;k++)for(const f of [-1,1])q.block('#15181c',(k-(n-1)/2)*.12,2.6,f*.585,.05,.26,.012)
  b.add(q.geo(),null,t.x,t.ground,-t.d,0,ry,0)
}

// The same tower from close by, its wheels turning with the rope. Local x
// runs across, toward the piste; the arm stops short of the cabins'
// hangers and stays above their roofs.
export function closeTower(o,line,t,n,seed,lattice,G=gauge/2){
  const ry=atan2(-line.ox,line.od),q=new Crafted(),h=t.y-t.ground,co=cos(ry),si=sin(ry),wheelG=ropeWheel(.24,.1,16).rotateZ(PI/2)
  q.made=CONCRETE;q.add(footing(),'#8b9298',0,-3,0);q.made=0
  q.add(pylonForm({top:.4,y:h-.8,reach:G+.17,r0:.55,r1:.34,lattice,seed,climb:-1,arm:.3,deep:.5}),null)
  for(const f of [-1,1]){
    q.as(PAINT,plate,0,2.6,.68*f,.55,.42,.03).as(METAL,zinc,0,2.6,.47*f,.08,.08,.42).as(METAL,zinc,0,2.6,.46*f,1,.06,.06)
    for(let k=0;k<n;k++)q.block('#15181c',(k-(n-1)/2)*.12,2.6,f*.70,.05,.26,.012)
  }
  for(const s of [-1,1]){
    const pts=[-1.2,-.4,.4,1.2].map(z=>[s*G,h-.24,z])
    wheelCarriage(q,pts,h-.65,s)
    o.made=METAL
    // Down the hill on the far rope, up it on the near one.
    for(const [x,y,z] of pts)wheelAt(o,wheelG.clone().rotateY(ry),t.x+x*co+z*si,t.ground+y,-t.d+z*co-x*si,s*speed/.24)
    o.made=0
  }
  wheelG.dispose()
  o.add(q.geo(),null,t.x,t.ground,-t.d,0,ry,0)
}
function haulRope(b,line){
  // The haul rope: up one side, round the top wheel, down the other, round the bottom wheel.
  const P=[],add=(s,l,y)=>{const p=line.at(s,l);P.push(vec(p.x,y,-p.d))}
  const ropeAt=(s,l)=>add(s,l,line.ropeY(s)+.02)
  for(let s=length-mouth;s>=mouth;s-=4.5)ropeAt(s,gauge/2)
  for(const s of [mouth,0])add(s,gauge/2,line.stations[0].y+hang+.02)
  for(let k=1;k<12;k++){const a=k/12*PI;add(-wheel*sin(a),wheel*cos(a),line.stations[0].y+hang+.02)}
  for(const s of [0,mouth])add(s,-gauge/2,line.stations[0].y+hang+.02)
  for(let s=mouth;s<=length-mouth;s+=4.5)ropeAt(s,-gauge/2)
  for(const s of [length-mouth,length])add(s,-gauge/2,line.stations[1].y+hang+.02)
  for(let k=1;k<12;k++){const a=k/12*PI;add(length+wheel*sin(a),-wheel*cos(a),line.stations[1].y+hang+.02)}
  for(const s of [length,length-mouth])add(s,gauge/2,line.stations[1].y+hang+.02)
  P.push(P[0].clone())
  b.add(new T.TubeGeometry(new T.CatmullRomCurve3(P,false,'catmullrom',0),P.length-1,.032,4),steel)
}
// The two ropes of a laid line from s0 to s1, and the half turn round the wheel at its end.
function ropeSpan(b,line,s0,s1){
  const tube=P=>b.add(new T.TubeGeometry(new T.CatmullRomCurve3(P,false,'catmullrom',0),P.length-1,.032,4),steel),n=Math.ceil((s1-s0)/4.5)
  const on=(s,l)=>{const p=line.at(s,l);return vec(p.x,line.ropeY(s)+.02,-p.d)}
  for(const l of [-gauge/2,gauge/2])tube(Array.from({length:n+1},(_,i)=>on(s0+(s1-s0)*i/n,l)))
  for(const [end,at,k] of [[s0,0,-1],[s1,line.length,1]])if(end===at)tube(Array.from({length:13},(_,i)=>on(at+k*wheel*sin(i/12*PI),wheel*cos(i/12*PI))))
}
// Builds the pieces {d,build} of a line in order down the hill and notes which stretch of the batch each takes.
function inOrder(o,pieces){
  const box=new T.Box3()
  let at=0
  for(const q of pieces.sort((a,b)=>a.d-b.d)){
    const n=o.parts.length;q.build();q.ball=new T.Sphere();q.from=at;box.makeEmpty()
    for(const g of o.parts.slice(n)){g.computeBoundingBox();box.union(g.boundingBox);at+=(g.index??g.attributes.position).count}
    q.to=at;box.getBoundingSphere(q.ball)
  }
  return pieces
}
// Whatever is not the walking passenger stands still.
const rigged=b=>{for(const g of b.parts)if(!g.attributes.queueRig)g.setAttribute('queueRig',new T.BufferAttribute(new Float32Array(g.attributes.position.count*2),2))}

// The whole line: one batched mesh for the steel, concrete and rope, one
// instanced draw for the cabins going round.
export class GondolaLift{
  constructor(parent,c){
    this.root=group(parent)
    this.course=c
    this.turn={value:0}
    const line=this.line=gondolaLine(c),b=new Parts(),d=new Parts(),names=[],trim=trims[c.m.id]||teal
    this.mat=new T.MeshLambertMaterial({vertexColors:true})
    this.queue=line.stations.map((st,i)=>publicQueue(c,i))
    this.queueStep=[null,null];this.queueComplete=[false,false]
    this.queueMove=[new T.Vector4(0,0,0,-1),new T.Vector4(0,0,0,0)]
    this.queuePose=[new T.Vector4(),new T.Vector4()]
    // A line laid on the open mountain (open-lifts.js) is a dozen times as long: only what is near `here` is drawn, and `away` are its other cabins.
    const {cabins}=line,laid=this.laid=!!c.lift.length
    if(laid){this.away=[];this.pieces=inOrder(b,this.spans((st,i)=>station(b,d,line,st,trim,names,this.queue[i],i,c),(t,i)=>tower(b,line,t,i%3+1),b))}
    else{
    line.stations.forEach((st,i)=>station(b,d,line,st,trim,names,this.queue[i],i,c))
    line.towers.forEach((t,i)=>tower(b,line,t,i+1))
    haulRope(b,line)
    }
    rigged(b)
    const people=new T.MeshLambertMaterial({vertexColors:true})
    people.onBeforeCompile=shader=>{
      shader.uniforms.queueMove={value:this.queueMove}
      shader.uniforms.queuePose={value:this.queuePose}
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute vec2 queueRig;
uniform vec4 queueMove[2];
uniform vec4 queuePose[2];`).replace('#include <begin_vertex>',`#include <begin_vertex>
if(queueRig.x>0.5){
  int k=int(queueRig.x)-1;
  vec4 walk=queueMove[k];
  if(walk.w<0.0){
    transformed=vec3(0.0);
  }else{
    vec4 legs=queuePose[k];
    // Equipment ducks with the carrying glove as a rigid piece, not a leg.
    bool carry=queueRig.y>1.5;
    float trim=carry?0.0:queueRig.y;
    transformed.y-=walk.w*0.36*smoothstep(0.40,1.54,carry?${carryHeight}:transformed.y-legs.w);
    float gait=trim*legs.x;
    transformed+=walk.xyz+vec3(gait*legs.y,abs(trim)*max(0.0,sign(trim)*legs.x)*0.48,gait*legs.z);
  }
}`)
    }
    people.customProgramCacheKey=()=>'gondola-station-queue'
    this.static=b.mesh(this.root,people)
    this.static.castShadow=false
    // What the lowest level leaves out: the fine steelwork, and the sign faces with the resort's name.
    this.detail=d.mesh(this.root,this.mat)
    this.detail.castShadow=false
    this.plain=this.static.geometry;this.fine=this.detail.geometry;this.plain.userData.pieces=this.pieces
    this.names=put(this.root,mergeGeometries(names,false),new T.MeshLambertMaterial({map:typeof document==='undefined'?null:nameBoard(c,trim)}))
    for(const g of names)g.dispose()
    this.names.castShadow=false
    this.shell=cabinShell()
    this.lite=cabinShell(false)
    this.cabinLoad=new T.InstancedBufferAttribute(new Float32Array(cabins*3),3).setUsage(T.DynamicDrawUsage)
    for(const g of [this.shell,this.lite])g.setAttribute('cabinLoad',this.cabinLoad)
    this.loads=new Uint8Array(cabins*2)
    this.openings=new Float32Array(cabins)
    // Each resort paints its cabins its own colour, with every fourth one in a second livery.
    const [base,accent]=liveries[c.m.id]||liveries.vento
    this.paint=Array.from({length:cabins},(_,i)=>new T.Color(i%4===3?accent:base))
    this.cabins=new T.InstancedMesh(this.shell,cabinPaint(),cabins)
    this.cabins.instanceColor=new T.InstancedBufferAttribute(new Float32Array(cabins*3),3).setUsage(T.DynamicDrawUsage)
    this.cabins.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Culled cabin by cabin in draw(), against the frame's own camera.
    this.cabins.frustumCulled=false
    this.cabins.castShadow=false
    // The glass shares the cabins' matrices: dark, a little see-through, catching the sun.
    this.glass=new T.InstancedMesh(cabinGlass(),new T.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.62,shininess:110,specular:new T.Color('#dfeaf2'),depthWrite:false}),cabins)
    this.glass.geometry.setAttribute('cabinLoad',this.cabinLoad)
    this.glass.material.onBeforeCompile=s=>{s.vertexShader=slideShader(s.vertexShader)}
    this.glass.material.customProgramCacheKey=()=>'cabinglass-sliding-doors'
    this.glass.instanceMatrix=this.cabins.instanceMatrix
    this.glass.frustumCulled=this.glass.castShadow=false
    this.root.add(this.cabins,this.glass)
    this.plainPaint=this.cabins.material;this.plainGlass=this.glass.material
    this.o=new T.Object3D()
    this.st={}
    this.air={}
    this.reach=1e9
    // Every cabin placed by update(): its matrix and the middle of its body.
    this.placed=new Float32Array(cabins*16)
    this.middle=new Float32Array(cabins*3)
    this.which=new Uint8Array(cabins)
    this.n=0
    this.ball=new T.Sphere(new T.Vector3(),2.3)
  }
  // The stations and towers of a laid line, each with the ropes from there down to the next.
  spans(station,tower,b){
    const {line}=this,L=line.length,stops=[0,...line.towers.map(t=>t.s),L-mouth,L]
    return [{d:line.T.d,build(){station(line.stations[0],0);ropeSpan(b,line,0,stops[1])}},{d:line.M.d,build(){station(line.stations[1],1);ropeSpan(b,line,L-mouth,L)}},
      ...line.towers.map((t,i)=>({d:t.d,build(){tower(t,i);ropeSpan(b,line,t.s,stops[i+2])}}))]
  }
  // Level 0 draws only the cabins near the camera, as the light shell with its own dark glass.
  // On High and Ultra (scenery.js notes it on the course) the two still meshes
  // change what they hold: the people and rope in one, the close stations in the other.
  near(){
    const c=this.course,line=this.line,b=new Parts(),o=new Crafted(),ground=drawnGround(c),{cabins}=line
    // Built in order down the line, so that the shadow pass can take the stretch the light reaches and leave the rest.
    const stop=(st,i)=>closeStation(o,line,st,trims[c.m.id]||teal,i,c,ground),post=(t,i)=>closeTower(o,line,t,this.laid?i%3+1:i+1,c.seed+i*13,latticed.has(c.m.id)) // the people are live (Platforms)
    const pieces=inOrder(o,this.laid?this.spans(stop,post,o):[...line.stations.map((st,i)=>({d:line.at(st.s).d,build:()=>stop(st,i)})),...line.towers.map((t,i)=>({d:t.d,build:()=>post(t,i)}))])
    if(!this.laid){haulRope(b,line);rigged(b)}
    // The full cabin with its six people is 16,600 triangles: only for the few close by, in a mesh of their own.
    const shell=cabinShell(true,true),paint=cabinPaint(true),beside=new T.InstancedMesh(shell,paint,cabins)
    shell.setAttribute('cabinLoad',new T.InstancedBufferAttribute(new Float32Array(cabins*3),3).setUsage(T.DynamicDrawUsage))
    beside.instanceColor=new T.InstancedBufferAttribute(new Float32Array(cabins*3),3).setUsage(T.DynamicDrawUsage)
    beside.instanceMatrix.setUsage(T.DynamicDrawUsage);beside.frustumCulled=beside.castShadow=false;beside.count=0;beside.visible=false
    this.root.add(beside)
    const ry=atan2(-line.ox,line.od)
    const steel=shadowList(wheelBatch(o),pieces);steel.userData.pieces=pieces
    return {folk:this.laid?new T.BufferGeometry():b.geo(),steel,mat:craftedWheels(homeMaterial(c),this.turn,{value:180},vec(cos(ry),0,-sin(ry))),
      shell,paint,beside,glass:closeGlass(c)}
  }
  setDetail(level){
    const n=level>0&&this.course.decor>0?this.close??=this.near():null
    this.static.geometry=n?n.folk:this.plain
    if(n)this.live??=new Platforms(this.root,this.course,this.line)
    if(this.live)this.live.on=!!n
    this.detail.geometry=n?n.steel:this.fine;this.detail.material=n?n.mat:this.mat;this.detail.castShadow=!!n
    this.detail.onBeforeShadow=!n?()=>{}:(r,m,c,sun)=>this.only(reached.setFromProjectionMatrix(sunward.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)),true)
    this.detail.onAfterShadow=!n?()=>{}:()=>this.only(this.seen)
    this.reach=this.laid?level>0?170:120:level>0?1e9:120;this.level=level;this.cabins.geometry=level>0?this.shell:this.lite;if(!n&&this.close)this.close.beside.visible=false;this.cabins.material=n?n.paint:this.plainPaint;this.glass.material=n?n.glass:this.plainGlass;this.glass.visible=this.detail.visible=this.names.visible=level>0
  }
  // Of the close stations and towers the stretch of the line that a frustum reaches (null: all of it).
  only(frustum,dark=false){
    const {geometry:g}=this.detail,all=g.userData.pieces;if(!all)return
    const part=all.filter(q=>(!frustum||frustum.intersectsSphere(q.ball))&&!(this.laid&&abs(q.d-this.here)>260)),span=q=>dark?q.dark:[q.from,q.to]
    if(!part.length)return g.setDrawRange(0,0)
    const from=span(part[0])[0];g.setDrawRange(from,span(part.at(-1))[1]-from)
  }
  // Only the cabins the camera sees (`seen`, a frustum; null: all of them).
  // Chairlift.draw calls this from the scene's draw hook each frame.
  draw(seen,eye){
    if(!this.root.visible)return
    this.only(this.seen=seen)
    if(seen)this.live?.draw(seen,eye)
    const m=this.cabins,ball=this.ball,near=eye&&this.cabins.material!==this.plainPaint?this.close.beside:null,next=[]
    let k=0
    for(let i=0;i<this.n;i++){
      if(seen&&!seen.intersectsSphere(ball.set(ball.center.fromArray(this.middle,i*3),2.3)))continue
      if(near&&ball.center.distanceToSquared(eye)<besideReach**2){next.push(i);continue}
      m.instanceMatrix.array.set(this.placed.subarray(i*16,i*16+16),k*16)
      m.setColorAt(k,this.paint[this.which[i]])
      this.cabinLoad.setXYZ(k,this.loads[i*2],this.loads[i*2+1],this.openings[i])
      k++
    }
    m.count=k
    // The glass is one draw for all: the close cabins' places come after the rest.
    next.forEach((i,j)=>{
      const at=this.placed.subarray(i*16,i*16+16),load=near.geometry.attributes.cabinLoad
      m.instanceMatrix.array.set(at,(k+j)*16);near.instanceMatrix.array.set(at,j*16)
      near.setColorAt(j,this.paint[this.which[i]])
      for(const [a,to] of [[load,j],[this.cabinLoad,k+j]])a.setXYZ(to,this.loads[i*2],this.loads[i*2+1],this.openings[i])
      near.instanceMatrix.needsUpdate=near.instanceColor.needsUpdate=load.needsUpdate=true
    })
    if(this.close)this.close.beside.visible=(this.close.beside.count=next.length)>0
    this.glass.count=k+next.length
    m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=this.cabinLoad.needsUpdate=true
  }
  // Every cabin at the lift clock `time`; `hide` is the one the player rides (drawn from inside).
  update(time,d,air=time,hide=-1){
    const line=this.line,c=this.course,o=this.o,st=this.st
    this.turn.value=time
    this.root.visible=this.laid||d<line.M.d+260&&d>-60
    if(!this.root.visible)return
    if(this.laid){
      this.here=d;this.away.length=0
      const close=this.detail.geometry!==this.fine,near=abs(d-line.T.d)<260||abs(d-line.M.d)<260
      if(close)this.static.visible=false
      else{nearPieces(this.static,d,260);this.detail.visible=near&&this.level>0}
      this.names.visible=near&&this.level>0
    }
    const live=this.live?.on?this.live:null
    live?.update(time,d,hide)
    let k=0
    const move=this.queueMove,poses=this.queuePose
    const nearby=[abs(d-line.T.d)<trafficRange,abs(d-line.M.d)<trafficRange]
    for(let j=0;j<2;j++){
      if(!nearby[j]){this.queueStep[j]=null;this.queueComplete[j]=false}
      move[j].set(0,0,0,j===0&&!this.queueComplete[j]||j===1&&this.queueComplete[j]?-1:0)
      poses[j].set(0,0,0,0)
    }
    for(let i=0;i<line.cabins;i++){
      if(i===hide)continue
      const tau=time+i*line.interval
      cabinAt(line,tau,st)
      const p=line.at(st.s,st.l)
      if(abs(p.d-d)>this.reach){this.away?.push(p.x,st.y,p.d,i);continue}
      const yaw=heading(line,tau)
      // Off a tower's sheaves a cabin rocks fore and aft; a crosswind leans it.
      let past=99
      if(st.station==null)for(const t of line.towers){const e=(st.s-t.s)*-Math.sign(st.l);if(e>=0)past=min(past,e)}
      const rock=.05*Math.exp(-past/14)*sin(past*.36)
      const w=c.wind.sample(air,p.x,-p.d,1,this.air),cross=w.x*cos(yaw)-w.z*sin(yaw)
      const lean=st.station==null?clamp(.0011*w.speed*w.speed,0,.09)*cross+.012*sin(1.9*time+i):0
      o.position.set(p.x,st.y,-p.d)
      o.rotation.set(rock+.008*sin(1.7*time+i*1.3),yaw,lean,'YXZ')
      o.updateMatrix()
      o.matrix.toArray(this.placed,k*16)
      this.middle[k*3]=p.x;this.middle[k*3+1]=st.y-2.1;this.middle[k*3+2]=-p.d
      const group=cabinGroup(line,tau,i)
      this.loads[k*2]=group.count
      if(live)this.loads[k*2]=live.cabin(i,st,group.count)
      else if(st.station!=null&&nearby[st.station]){
        const j=st.station,head=this.queue[j].head
        if(!this.queueComplete[j]&&group.count>0&&(this.queueStep[j]==null||this.queueStep[j]===i)){
          const cross=trafficCrossing(line,j,tau,st,head)
          if(cross){
            this.queueStep[j]=i
            const stn=line.stations[j],doorU=(st.s-stn.s)*stn.dir
            const du=(carryingDoorU(cross,head,doorU)-head.u)*stn.dir,dl=cross.l-head.l
            move[j].set(du*line.ox+dl*line.nx,cross.h-.052,-du*line.od-dl*line.nd,cross.duck)
            poses[j].set(sin(cross.phase)*cross.amp*.16,j===0?line.nx:-line.nx,j===0?-line.nd:line.nd,line.stations[j].y+.052)
            this.loads[k*2]--
            this.queueComplete[j]=cross.complete
          }else if(this.queueStep[j]===i)this.queueComplete[j]=true
        }
        // The just-unloaded seat stays empty until the carrier rounds the
        // bullwheel. Its regular fleet group then takes over as before.
        if(j===0&&this.queueComplete[j]&&st.l>0&&this.queueStep[j]===i&&this.loads[k*2]===group.count&&group.count>0)this.loads[k*2]--
      };this.loads[k*2+1]=group.variant
      this.openings[k]=st.doors
      this.which[k]=i
      k++
    }
    this.n=k
    this.draw(null)
  }
  dispose(){this.shell.dispose();this.lite.dispose();this.plain.dispose();this.fine.dispose();this.mat.dispose();this.plainPaint.dispose();this.plainGlass.dispose();if(this.close)for(const k of Object.values(this.close))k.dispose();disposeTree(this.root)}
}

// Inside the cabin: the lower panels, the frames between the windows,
// two benches facing each other, the ceiling with a skylight to the
// hanger and grip above, the doors that slide open, glass all round, and
// the rider sitting on the front bench looking back down the line.
export function interior(rider,crew,course,seated=true){
  const near=course.decor>0,root=new T.Group(),b=new Parts(),{pants,deck}=rider.colors
  const wall='#cfd6dc',trim='#9aa7b2'
  if(!near){
  const cushion='#2b5f86',fl='#2c3138',E=.93
  b.block(fl,0,-3.1,0,1.8,.06,1.8)
  for(const s of [-1,1]){
    // Panels under the windows, front/back and the side opposite the doors.
    b.block(wall,0,-2.86,s*E,1.84,.5,.04).block(trim,0,-2.6,s*(E-.03),1.84,.05,.1)
    b.block(wall,0,-1.38,s*E,1.84,.22,.04).block(wall,s*E,-1.38,0,.04,.22,1.84)
    // Corner pillars and the middle frame of each face.
    for(const t of [-1,1])b.block(trim,s*.9,-2.05,t*.9,.07,1.2,.07)
    b.block(trim,0,-2.05,s*.92,.05,1.1,.05)
    // Benches across the front and back, with a backrest under the window.
    b.block(seat,0,-2.85,s*.7,1.7,.48,.38).block(cushion,0,-2.58,s*.7,1.68,.09,.4,.03).block(cushion,0,-2.4,s*.86,1.68,.3,.08,.03)
  }
  b.block(wall,-E,-2.86,0,.04,.5,1.84).block(trim,-E+.03,-2.6,0,.1,.05,1.84).block(trim,-.92,-2.05,0,.05,1.1,.05)
  b.block(trim,E-.03,-2.6,0,.1,.05,1.84)
  // Ceiling round a skylight, a grab rail and the light strip.
  for(const s of [-1,1])b.block(wall,s*.6,-1.29,0,.66,.04,1.84).block(wall,0,-1.29,s*.6,.54,.04,.66)
  b.block(zinc,0,-1.42,.3,1.2,.03,.03).block('#fff6d8',0,-1.32,-.5,.9,.02,.08)
  // A route card by the door and the cabin number.
  b.block('#f6f8fb',.91,-1.62,.78,.02,.14,.11).block(red,.9,-1.57,.78,.02,.03,.1)
  // Above the roof: the hanger and the grip on the rope, seen through the skylight.
  b.bar(iron,.041,[.12,-.05,0],[.12,-.76,0]).bar(iron,.05,[.12,-.76,0],[0,-1.19,0]).block(iron,0,0,0,.38,.18,.42).block(slate,0,-1.2,0,1.0,.06,1.0)
  // Your legs and boots off the front bench; your skis or board in the rack outside.
  if(seated)for(const s of [-1,1]){
    const x=-.3+s*.13
    b.bar(pants,.075,[x,-2.52,.62],[x,-2.56,.2]).bar(pants,.065,[x,-2.56,.2],[x,-3.0,.12]).block('#1c1f24',x,-3.0,.02,.13,.16,.32)
    if(!rider.board)b.block(deck,-1.02,-2.4,s*.74,.025,1.7,.075)
  }
  if(seated&&rider.board)b.block(deck,-1.03,-2.3,-.66,.03,1.6,.28,.08)
  }
  // The player uses one front seat, so use the other visible seats in
  // this private view. The outside is still drawn with the fleet's group.
  const slots=[0,2,1,5]
  const taken=slots.map((_,i)=>slots[(i+crew.variant)%slots.length]).slice(0,crew.count),people=near&&taken.length?seatCrew(root,taken):null
  if(!near)for(const i of taken)seatPassenger(b,i,true)
  const opaque=new T.Mesh(near?cabinInside(rider,seated):b.geo(),near?cabinLining(course):new T.MeshLambertMaterial({vertexColors:true}))
  // Glass: every pane is one plane, faintly blue, catching the sun.
  const panes=new Parts()
  for(const s of [-1,1])panes.block('#bcd8ea',0,-2.05,s*.955,1.8,1.12,.01)
  panes.block('#bcd8ea',-.955,-2.05,0,.01,1.12,1.8)
  panes.block('#bcd8ea',0,-1.28,0,.54,.01,.54)
  const glassMat=new T.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.13,shininess:90,specular:new T.Color('#ffffff'),depthWrite:false,side:T.DoubleSide})
  if(near)fairGlass(glassMat,course,true)
  const pane=new T.Mesh(panes.geo(),glassMat)
  pane.renderOrder=6
  // The doors: two leaves on the +x side that slide apart.
  const leaf=near?cabinLeaf((liveries[course.m.id]||liveries.vento)[0]):new Parts().block(red,0,-2.82,0,.045,.56,.45,.02).block(wall,-.03,-2.82,0,.02,.5,.42).block(trim,0,-2.05,-.215,.05,1.1,.03).block(zinc,-.04,-2.25,.2,.03,.2,.03).geo()
  const leafGlass=new Parts().block('#bcd8ea',0,-2.05,0,.01,1.08,.42).geo()
  const leaves=[-1,1].map(s=>{
    const g=group(root,.955,0,s*.225)
    g.add(new T.Mesh(leaf,opaque.material),new T.Mesh(leafGlass,glassMat))
    if(s<0)g.scale.z=-1
    return g
  })
  root.add(opaque,pane)
  root.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=false})
  return {root,leaves,people}
}

// The rider's look round the cabin: drag on the picture, the arrow keys
// or a gamepad's right stick. Installed once per world; read only while
// the gondola is being ridden.
function looking(world){
  if(world.gondolaLook)return world.gondolaLook
  const look=world.gondolaLook={yaw:0,pitch:0,idle:9,keys:new Set()}
  const on=()=>world.mode==='lift'&&world.liftRide==='gondola'&&!world.boarding?.m
  let p=null
  addEventListener('pointerdown',e=>{if(!on()||e.button>0||e.target.closest?.('button,[data-do],a,input,select'))return;p={id:e.pointerId,x:e.clientX,y:e.clientY}})
  addEventListener('pointermove',e=>{
    if(!p||p.id!==e.pointerId||!on())return
    const k=2.6/max(320,world.height||innerHeight)
    look.yaw+=(e.clientX-p.x)*k;look.pitch+=(e.clientY-p.y)*k*.8;look.idle=0
    p.x=e.clientX;p.y=e.clientY
  })
  for(const ev of ['pointerup','pointercancel'])addEventListener(ev,e=>{if(p?.id===e.pointerId)p=null})
  addEventListener('keydown',e=>{if(on()&&e.key.startsWith('Arrow')){look.keys.add(e.key);e.preventDefault()}})
  addEventListener('keyup',e=>look.keys.delete(e.key))
  addEventListener('blur',()=>look.keys.clear())
  return look
}
function steerLook(look,dt){
  const k=look.keys,pad=navigator.getGamepads?.()?.find(g=>g?.connected)
  let x=(k.has('ArrowLeft')?-1:0)+(k.has('ArrowRight')?1:0),y=(k.has('ArrowUp')?-1:0)+(k.has('ArrowDown')?1:0)
  if(pad){const ax=pad.axes[2]||0,ay=pad.axes[3]||0;if(abs(ax)>.18)x+=ax;if(abs(ay)>.18)y+=ay}
  if(x||y){look.yaw+=x*1.3*dt;look.pitch+=y*.9*dt;look.idle=0}
  look.idle+=dt
  // Left alone for a while, the gaze drifts back to the view down the line.
  if(look.idle>4){look.yaw=damp(look.yaw,0,.6,dt);look.pitch=damp(look.pitch,0,.6,dt)}
  look.yaw=clamp(look.yaw,-1.9,1.9);look.pitch=clamp(look.pitch,-.55,.4)
}

// Up the top section in a cabin, at the rope's own speed: out of the mid
// station past the platform as the doors close, onto the rope, over the
// towers and into the top station, where it slows and the doors open.
export function gondolaRide(world,dt){
  const c=world.c,cam=world.camera,time=world.time,chairs=world.lift.chairs
  const lift=chairs.gondola??=new GondolaLift(world.scene,c)
  const line=lift.line,look=looking(world)
  if(world.liftSeat==null){
    world.liftSeat=0
    world.gondola={tau:line.ride.from,swing:0,spin:0,lean:0,tilt:0,last:null}
  }
  const g=world.gondola
  world.wind=(world.wind||0)+dt
  const roam=world.roamGondola?.aboard?world.roamGondola:null
  g.tau=roam?roam.tau:min(line.ride.to,g.tau+dt)
  world.liftDone=!roam&&g.tau>=line.ride.to
  const st=cabinAt(line,g.tau,{}),p=line.at(st.s,st.l),d=p.d,yaw=heading(line,g.tau)
  const y=st.y,below=c.heightAt(p.x,d),r={...world.idle,d,x:p.x,y:below,ground:below,speed:0,jump:9}
  world.field.update(d-70)
  world.scenery.update(d-70,false,world.wind,world.quality)
  world.sky.update(time,r,false)
  world.lift.update(time,d,world.wind)
  lift.update(roam?time+(world.lift.ahead??0):g.tau,d,world.wind,roam?roam.cabin:0)
  world.rider.root.visible=false
  // The cabin hangs 2.3 m under its grip: a pendulum near 2 rad/s. Speeding
  // up or slowing swings it fore and aft, running over a tower's sheaves
  // kicks it, and a crosswind leans it and sets it rocking. In a station
  // the rails hold it.
  const w=c.wind.sample(world.wind,p.x,-p.d,c.exposure(d),{}),cross=w.x*cos(yaw)-w.z*sin(yaw)
  const held=st.station!=null,damping=held?3.5:.22,wn=2.07
  for(const t of line.towers)if(g.last!=null&&(g.last-t.s)*(st.s-t.s)<0)g.spin+=.075
  g.last=st.s
  for(let left=dt;left>1e-6;left-=1/120){
    const h=min(left,1/120)
    g.spin+=(-wn*wn*g.swing-damping*g.spin+st.a/2.3)*h;g.swing+=g.spin*h
    g.tilt+=(-wn*wn*g.lean-damping*g.tilt+(held?0:(.0016*w.speed*w.speed*cross+.25*(w.gust-.5)*sin(time*1.1))))*h;g.lean+=g.tilt*h
  }
  if(!world.cabin||world.cabinFor!==world.rider||world.cabinRun!==g){
    // Freeze actual cabin colours and occupancy at entry. Station
    // turnaround may change offshore groups, never the people beside us.
    const crew=roam?cabinGroup(line,roam.board+roam.cabin*line.interval,roam.cabin):{count:0}
    world.cabin?.removeFromParent()
    if(world.cabinParts)disposeTree(world.cabinParts.root)
    world.cabinParts=interior(world.rider,crew,world.c)
    world.cabin=world.cabinParts.root
    world.scene.add(world.cabin)
    world.cabinFor=world.rider;world.cabinRun=g
  }
  const cab=world.cabin
  cab.visible=true
  cab.position.set(p.x,y,-p.d)
  cab.rotation.set(g.swing,yaw,g.lean,'YXZ')
  cab.updateMatrixWorld()
  const open=g.doors=st.doors
  world.cabinParts.people?.(time)
  for(const [i,l] of world.cabinParts.leaves.entries())l.position.z=(i?1:-1)*(.225+.42*open)
  // Seated on the front bench, eyes about at the window rail, looking back
  // down the line and a little toward the piste.
  steerLook(look,dt)
  const eye=vec(-.3,-1.78,.46).applyMatrix4(cab.matrixWorld)
  cam.position.copy(eye)
  const q=new T.Quaternion().setFromEuler(new T.Euler(-.3-look.pitch,-.95-look.yaw,0,'YXZ'))
  cam.quaternion.copy(cab.quaternion).multiply(q)
  cam.fov=64
  roam?.blendCamera?.(cam,dt)
  world.present(dt,false,r,false)
}
