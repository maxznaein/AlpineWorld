// Close maritime fittings live on the existing Merrowfell landmarks. Nothing here is a solid.
import * as T from 'three'
import {Parts} from './mesh.js'
import {touchy} from './ios.js'
const {sin,cos,PI,abs,hypot}=Math
const tar='#302c29',oak='#866d4e',rope='#b39b75',iron='#485052',ice='#c5d9dd',wet='#49483a'
const ring=(b,c,x,y,z,r,t,n=16,flat=false)=>b.add(new T.TorusGeometry(r,t,4,n),c,x,y,z,flat?PI/2:0)
function cord(b,c,r,points,n=5){
  for(let i=1;i<points.length;i++)b.bar(c,r,points[i-1],points[i],r,n)
}
function coil(b,x,y,z,r){
  const p=[];for(let i=0;i<=40;i++){const a=i/40*PI*5.5,R=r*(.35+.65*i/40);p.push([x+R*cos(a),y+.016*sin(a*.55),z+R*.70*sin(a)])}cord(b,rope,.032,p)
}
// Hemp diamond net follows the belly of the drape. Its corks sit on the actual headrope.
function net(b,x,y,z,w,h){
  const at=(u,v)=>[x+.15*sin(v*PI)-v*.08,y-v*h-.13*sin(u*PI),z+u*w]
  for(const dir of [-1,1])for(let k=-6;k<=10;k++){const p=[]
    for(let j=0;j<=6;j++){const u=(k+dir*j*.5)/8;if(u>=0&&u<=1)p.push(at(u,j/6))}cord(b,'#596054',.015,p,3)}
  const top=Array.from({length:9},(_,i)=>at(i/8,0));cord(b,rope,.028,top)
  for(const i of [0,2,4,6,8])b.oval('#ad7f46',...top[i],.075,.064,.11,0,0,0,6)
}
// A fish box has side slats and an open top, not another solid painted crate.
function box(b,x,y,z){
  b.block('#645a46',x,y+.05,z,.72,.1,.99)
  for(const s of [-1,1]){
    for(const t of [-1,1])b.block('#584b39',x+.32*s,y+.21,z+.45*t,.07,.42,.065)
    for(let k=0;k<3;k++){b.block(k===1?'#907954':oak,x+.36*s,y+.10+k*.13,z,.04,.095,.97)
      b.block('#806a4a',x,y+.10+k*.13,z+.49*s,.74,.095,.04)}}
  for(let i=0;i<3;i++)b.oval(i===1?'#8e9e9f':'#a4afb0',x+(i-1)*.17,y+.12,z+.08*cos(i),.07,.047,.32,0,.18*(i-1),0,7)
}
function gull(b,x,y,z,a){
  const g=new Parts();for(const s of [-1,1])g.bar('#786954',.014,[s*.06,0,0],[s*.06,.09,0],.012,4)
  g.oval('#f2f1e8',0,.16,.025,.112,.104,.24,0,0,0,8)
  for(const s of [-1,1]){
    g.oval('#7d8586',s*.065,.19,.08,.071,.067,.195,-.12,0,s*.12,8)
    g.oval('#404745',s*.055,.185,.215,.045,.04,.115,0,s*.07,0,6)}
  g.oval('#faf7e8',0,.265,-.15,.083,.084,.08,0,0,0,7).bar('#c79a43',.031,[0,.25,-.2],[0,.247,-.323],.009,6)
  for(const s of [-1,1])g.oval('#272927',s*.073,.278,-.166,.012,.012,.014,0,0,0,5)
  b.add(g.geo(),null,x,y,z,0,a)
}
function jetty(q){
  const b=new Parts(),h=q.hz
  for(let i=0;i<2*h;i+=3){const z=-h+.25+i; b.block(i%2?'#51493c':'#584c3c',0,.0608,z,4.595,.0015,.437);}
  // Split grain, iron spikes and tide-stained ice stop at the pile, not on the sea or the snow.
  for(let k=0;k<h*4;k+=2){const z=-h+.25+.5*k;for(const s of [-1,1]){
    b.block('#332e29',s*1.66,.065,z,.062,.008,.064)
    if(k%6===0)b.block('#a08d72',s*.53,.064,z+.12*sin(k+s),.62+.44*cos(k),.006,.017)}}
  for(let z=-h+1;z<=h;z+=4)for(const s of [-1,1]){
    const x=2.1*s;b.bar(wet,.181,[x,-1.47,z],[x,-.87+.07*sin(z),z],.174,7)
    b.oval(ice,x-.105,-.86,z+.055,.114,.25+.09*cos(z),.13,0,.33,0,6)
    if((z+h-1)%12===0)for(const off of [-.065,.064])b.bar(ice,.04,[x-.145,-.88,z+off],[x-.147,-1.39-.09*cos(z+off*15),z+off],.004,5)
  }
  for(const z of [-18,-2,14]){ring(b,tar,2.32,-.46,z,.34,.085,14);cord(b,rope,.027,[[2.09,.58,z],[2.31,.08,z],[2.32,-.1,z]])}
  for(const z of [-20,-7,11]){b.bar(iron,.105,[-1.66,.06,z],[-1.66,.43,z],.13,8);coil(b,-1.08,.099,z+.42,.45)}
  box(b,.64,.07,2.8);box(b,.72,.07,3.94);box(b,-.97,.07,-9.5)
  b.bar(oak,.072,[1.52,.06,-3.7],[1.52,1.22,-3.7],.065).bar(oak,.072,[1.52,.06,-.5],[1.52,1.22,-.5],.065)
  net(b,1.52,1.14,-3.7,3.2,.85);return b
}
function boat(q){
  const b=new Parts(),s=q.seed%2?-1:1
  for(const side of [-1,1])for(const z of [-.75,2.45]){
    ring(b,tar,side*1.5,.52,z,.23,.063,12); // turn tyres against the hull rather than across it
    b.parts.at(-1).translate(-side*1.5,-.52,-z).rotateY(PI/2).translate(side*1.5,.52,z)
    cord(b,rope,.022,[[side*1.26,1.01,z+.1],[side*1.5,.72,z]])
  }
  net(b,s*1.12,1.22,-1.27,1.8,.68);coil(b,0,1.13,-2.65,.41);box(b,-s*.57,.82,3.28)
  for(const x of [-.46,0,.46])b.block('#756d5f',x,2.155,-.163,.044,.6,.045)
  b.bar('#bbc8c9',.03,[-.68,2.52,-.21],[.68,2.52,-.21],.03,5)
  // Bed a gull's feet into the flat top of the existing snowy wheelhouse.
  if(q.seed!==2)gull(b,.38,2.996,.55,s*1.2)
  return b
}
function light(){
  const b=new Parts()
  // Salt-weathered doorway with rim and hinge straps; apron lies against the original plinth.
  for(const s of [-1,1])b.block('#99918a',s*.54,2.32,2.40,.13,2.12,.25)
  b.block('#b2ada0',0,3.38,2.36,1.25,.19,.31)
  for(let i=-2;i<=2;i++)b.block(i%2?oak:'#71604b',i*.176,2.31,2.52,.166,1.78,.043)
  for(const y of [1.76,2.85])b.block(iron,0,y,2.551,.86,.056,.035)
  ring(b,iron,-.28,2.27,2.574,.055,.012,10)
  for(const h of [4,8,11.6]){const z=2.36-.066*(h-1.4);b.block('#819395',0,h,z+.08,.40,.68,.045)
    b.block('#dbd8c9',0,h,z+.116,.043,.73,.033).block('#dbd8c9',0,h,z+.113,.44,.048,.04)}
  for(let i=0;i<8;i++)b.add(new T.TorusGeometry(1.034+.025*cos(i),.028,4,24).rotateX(PI/2),'#f6d38b',0,15.12+i*.19,0)
  for(let i=0;i<20;i++){const a=i/20*2*PI;b.bar(iron,.025,[2.2*cos(a),14.88,2.2*sin(a)],[2.2*cos(a),15.48,2.2*sin(a)],.025,4)}
  for(let i=0;i<16;i++){const a=i*2*PI/16;b.block(i%3?'#797972':'#726f69',3.12*cos(a),.85+.13*cos(i),3.12*sin(a),.18,.53,.37,0,-a)}
  // On-axis at the ridge of the keeper's pitched store.
  gull(b,-4.9,4.73,0,.9);return b
}
const foam=`float band=sin(vDeep*7.-waveTime*1.65+.52*sin(vAt.x*.21)+1.1*wide);
  float shore=(1.-smoothstep(1.1,3.7,vDeep))*smoothstep(-.03,.24,vDeep)*(1.-smoothstep(55.,200.,length(vViewPosition)));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.53,.65,.65),shore*(.12+.5*smoothstep(.80,.99,band))*(.3+.7*floes));`
const seam=`{vec3 f=normalize(vFace);float bed=vSpot.y*.84+vSpot.x*.21+.24*sin(vSpot.z*.68)+.1*sin(vSpot.x*1.7);
    float split=abs(fract(bed)-.5);float joint=abs(fract(vSpot.z*.47+floor(bed)*.28+.17*sin(vSpot.y*1.2))-.5);
    float wear=(1.-smoothstep(.35,.78,f.y))*(1.-smoothstep(38.,150.,length(vViewPosition)));
    float fissure=1.-smoothstep(.014,.038+fwidth(bed),min(split,joint));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*(.72+.20*sin(bed*2.3)),wear*.62);
    diffuseColor.rgb*=1.-.48*wear*fissure;}`
// Above the stock arch's reachable feet only: beds spall in unequal steps on the exposed brow.
function needle(mesh,q,ground){
  const stock=mesh.geometry,g=stock.clone(),p=g.attributes.position,face=g.attributes.normal
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),above=y-ground(x,z)
    if(above<5.8)continue
    const u=(x-q.x)*cos(q.a)-(z+q.d)*sin(q.a),v=(x-q.x)*sin(q.a)+(z+q.d)*cos(q.a)
    const bed=(y+.17*u+.1*v)*.76,row=Math.floor(bed),edge=1-abs(2*(bed-row)-1)
    const relief=Math.min(1,(above-5.8)/3)*(.14+.67*edge*edge)*(.54+.46*sin(1.6*row+.68*u+.32*v))
    p.setXYZ(i,x-relief*face.getX(i),y-relief*face.getY(i),z-relief*face.getZ(i))
  }
  g.computeVertexNormals();g.computeBoundingSphere();mesh.geometry=g
  return ()=>{mesh.geometry=stock;g.dispose()}
}
function surface(mesh,snippet){
  const m=mesh.material,old=m.onBeforeCompile,key=m.customProgramCacheKey
  m.onBeforeCompile=function(s,r){old.call(this,s,r);s.fragmentShader=s.fragmentShader.replace('#include <alphamap_fragment>',snippet+'\n#include <alphamap_fragment>')}
  m.customProgramCacheKey=function(){return 'merrow-harbour/'+key.call(this)};m.needsUpdate=true
  return ()=>{m.onBeforeCompile=old;m.customProgramCacheKey=key;m.needsUpdate=true}
}
// Called only on quality changes. Restore stock shaders and release the close fittings on downgrade/VR.
export function harbourTier(sc,tier,env=globalThis){
  if(!tier||touchy(env)){sc.harbour?.dispose();sc.harbour=null;return}
  if(sc.harbour||sc.course.map.id!=='merrowfell')return
  const c=sc.course,plan=c.plan(),sea=plan.sea.level,root=new T.Group(),items=[],restore=[]
  root.name='Merrowfell harbour finish';sc.root.add(root)
  const mat=new T.MeshLambertMaterial({vertexColors:true}),dock=plan.blocks.find(q=>q.form==='jetty')
  // One batch for the jetty, nets and berthed boats; the two outlying boats and keeper's house cull separately.
  const batch=(geo,q,y)=>{const m=new T.Mesh(geo,mat);m.position.set(q.x,y,-q.d);m.receiveShadow=true;root.add(m);items.push(m)}
  let made=false,work
  function* fittings(){
    const berth=new Parts()
    try{for(const q of plan.blocks){
      if(!['boat','jetty','lighthouse'].includes(q.form))continue
      const g=(q.form==='boat'?boat(q):q.form==='jetty'?jetty(q):light()).geo()
      const y=q.form==='lighthouse'?sc.ground(q.x,-q.d):q.form==='jetty'?sea+1.35:sea
      if(q.form==='boat')g.scale(q.hz/4.6,q.hz/4.6,q.hz/4.6)
      g.rotateY(q.a)
      if(q.form==='jetty'||q.form==='boat'&&abs(q.x-dock.x)<8)berth.add(g,null,q.x-dock.x,y-sea,dock.d-q.d)
      else batch(g,q,y)
      yield
      if(q.form!=='boat'||abs(q.x-dock.x)>=8)continue
      // Catenaries end on actual pile centres at the 4 m spacing of the quay.
      const s=Math.sign(dock.x-q.x),k=q.hz/4.6
      for(const side of [-1,1]){const x=q.x-dock.x+s*1.2*k,z=dock.d-q.d+side*q.hz*.54,X=-s*2.1,Z=-dock.hz+1+4*Math.round((z+dock.hz-1)/4)
        cord(berth,rope,.032,[[x,1.05*k,z],[(x+X)/2,.74,(z+Z)/2],[X,1.77,Z]])}
    }
    batch(berth.geo(),dock,sea);yield
    // Shore-side fishers' cottages: nets dry on the gable balcony, beneath the ridge where the gulls roost.
    for(const h of plan.huts.filter(h=>h.d>c.length+110&&abs(h.x-dock.x)<88)){
      const p=new Parts(),s=h.x<dock.x?-1:1
      box(p,s*1.4,1.126,2.8);box(p,s*2.23,1.126,2.89);coil(p,-s*1.62,1.145,2.87,.4)
      // A gable rail runs from x=-3.5 to 3.5; turn the headrope to sit along it.
      const n=new Parts();net(n,0,1.945,0,2.2,.64);p.add(n.geo(),null,-1.35,0,3.44,0,PI/2)
      gull(p,-1.8,6.401,-1,s*.37)
      batch(p.geo().scale(h.scale,h.scale,h.scale).rotateY(.29),h,h.y);yield
    }}finally{for(const g of berth.parts)g.dispose()}
  }
  const ocean=sc.marks.find(m=>m.userData.time),eye=sc.marks.find(m=>m.geometry.getAttribute('stoneAt'))
  if(ocean)restore.push(surface(ocean,foam));if(eye)restore.push(needle(eye,plan.blocks.find(q=>q.form==='arch'),sc.ground),surface(eye,seam))
  sc.harbour={root,update(x,d){if(!made&&d>3900){work??=fittings();made=work.next().done}for(const m of items)m.visible=hypot(x-m.position.x,d+m.position.z)<100},
    dispose(){work?.return();for(const f of restore)f();for(const m of items)m.geometry.dispose();mat.dispose();root.removeFromParent()}}
  sc.harbour.update(c.at.x,c.at.d)
}
