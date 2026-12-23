// The machines that stand about, as they look from a few metres off: the
// groomer by the lift, the snow cannons, the patrol's snowmobile. Each keeps
// inside the plain one's outline (people.js), which is what a rider can hit.
// Local front is +z, as in people.js.
import * as T from 'three'
import {PI} from './mesh.js'
import {random} from './trails.js'
import {Crafted,heap,icicles,METAL,SNOW,RUBBER,GRILLE,PAINT,LAMP,VINYL,CAB,COAT,padding} from './homestead.js'
const {abs,min,max,sin,cos,atan2,hypot,round}=Math
const red='#c4202b',deep='#8d1a20',navy='#1f2c38',black='#1c1f24',tyre='#24272b',steel='#8f99a3',bright='#c3cad0',yellow='#f2c21b',amber='#ff9a1f',lens='#fff3c4',white='#edf3ff'

// Glass in its own plane, narrower at the top by `taper` a side; `tilt` leans it back.
function glass(b,x,y,z,w,h,yaw=0,tilt=0,taper=0){
  const g=new T.PlaneGeometry(w,h),p=g.attributes.position
  for(let i=0;i<4;i++)if(p.getY(i)>0)p.setX(i,p.getX(i)-Math.sign(p.getX(i))*taper)
  b.made=CAB;b.add(g,'#0d141b',x,y,z,tilt,yaw);b.made=0
}
// Something turned, unrolled by its own uv so its finish runs round it without a seam.
function turned(b,g,finish,colour,r,l,...at){
  const n=g.attributes.position.count,uv=g.attributes.uv,own=new Float32Array(n*3),spot=new Float32Array(n*3),seed=(b.parts.length*.6180339)%1
  for(let i=0;i<n;i++){own.set([finish,seed,finish===COAT?50:l/2],i*3);spot.set([uv.getX(i)*2*PI*r,uv.getY(i)*l+20-l/2,0],i*3)}
  g.setAttribute('craft',new T.BufferAttribute(own,3));g.setAttribute('craftAt',new T.BufferAttribute(spot,3))
  b.add(g,colour,...at)
}
// The line a track runs: a tight belt round its wheels, [z, y, r] each, cut into n equal links.
export function beltLine(wheels,n){
  const p=wheels.flatMap(([z,y,r])=>Array.from({length:32},(_,i)=>[z+r*cos(i*PI/16),y+r*sin(i*PI/16)])).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const half=l=>{const o=[];for(const q of l){while(o.length>1&&(o.at(-1)[0]-o.at(-2)[0])*(q[1]-o.at(-2)[1])-(o.at(-1)[1]-o.at(-2)[1])*(q[0]-o.at(-2)[0])<=0)o.pop();o.push(q)}return o.slice(0,-1)}
  const hull=[...half(p),...half([...p].reverse())],run=[0]
  hull.forEach((a,i)=>{const b=hull[(i+1)%hull.length];run.push(run[i]+hypot(b[0]-a[0],b[1]-a[1]))})
  return Array.from({length:n},(_,k)=>{
    const s=(k+.5)/n*run.at(-1),i=run.findIndex(v=>v>s)-1,a=hull[i],b=hull[(i+1)%hull.length],t=(s-run[i])/(run[i+1]-run[i])
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,atan2(b[1]-a[1],b[0]-a[0])]
  })
}
function track(b,x,width,wheels,n,rng){
  const line=beltLine(wheels,n),pos=[],idx=[]
  for(const [z,y,a] of line)for(const [s,t] of [[-1,0],[1,0],[1,.075],[-1,.075]])pos.push(s*width/2,y+cos(a)*t,z-sin(a)*t)
  for(let i=0;i<n;i++)for(let k=0;k<4;k++){const a=i*4+k,c=i*4+(k+1)%4,d=(i+1)%n*4+k,e=(i+1)%n*4+(k+1)%4;idx.push(a,c,d,c,e,d)}
  const belt=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3)).toNonIndexed()
  belt.computeVertexNormals()
  b.made=RUBBER;b.add(belt,tyre,x);b.made=0
  line.forEach(([z,y,a],i)=>{
    // A bar across every link, its ice teeth, and the snow it has carried up.
    const put=(finish,c,u,out,w,h,l)=>b.as(finish,c,x+u,y-cos(a)*out,z+sin(a)*out,w,h,l,0,-a)
    put(METAL,steel,0,.022,width+.03,.05,.045)
    if(i%2)for(const s of [-1,1])put(METAL,bright,s*width*.3,.03,.05,.062,.03)
    if(rng()<.62){const w=width*(.25+.6*rng());put(SNOW,white,(rng()-.5)*(width-w),.012,w,.03,.09)}
  })
}
function wheel(b,x,y,z,r,w,side){
  turned(b,new T.CylinderGeometry(r,r,w,18).rotateZ(PI/2),RUBBER,tyre,r,w,x,y,z)
  b.made=PAINT;b.add(new T.CylinderGeometry(r*.72,r*.62,.03,18).rotateZ(-side*PI/2),steel,x+side*(w/2+.012),y,z)
  b.made=METAL;b.add(new T.CylinderGeometry(r*.26,r*.3,.05,10).rotateZ(-side*PI/2),navy,x+side*(w/2+.03),y,z)
  for(let k=0;k<5;k++){const a=k*PI*.4;b.add(new T.CylinderGeometry(r*.1,r*.1,.012,7).rotateZ(PI/2),black,x+side*(w/2+.03),y+r*.48*sin(a),z+r*.48*cos(a))}
  b.made=0
}
// A lamp in its housing, looking along z.
function light(b,x,y,z,w,h,face=1,colour=lens){
  b.as(PAINT,black,x,y,z,w+.05,h+.05,.09).as(LAMP,colour,x,y,z+face*.05,w,h,.012)
}
export function groomerForm(seed=1){
  const b=new Crafted(),rng=random(seed+31),bar=(finish,c,r,p,q,n=7)=>{b.made=finish;b.bar(c,r,p,q,r,n);b.made=0}
  for(const s of [-1,1]){
    const X=s*1.45,wheels=[[1.84,.56,.36],[1.14,.345,.28],[.57,.345,.28],[0,.345,.28],[-.57,.345,.28],[-1.14,.345,.28],[-1.84,.56,.36]]
    track(b,X,.95,wheels.map(([z,y,r])=>[z,y,r+.01]),54,rng)
    for(const [z,y,r] of wheels)wheel(b,s*1.55,y,z,r-.035,.62,s)
    // The beam they hang from.
    b.as(PAINT,navy,X,.56,0,.6,.24,3.5)
    // Guard over the track, stepped for boots, with a grab rail and the winter's spray on it.
    b.as(COAT,red,s*1.4,1.06,-.1,.98,.05,3.5).as(COAT,deep,s*1.875,1.0,-.1,.04,.14,3.5)
    for(let k=0;k<5;k++)b.as(METAL,steel,s*1.5,1.092,.35+k*.24,.62,.014,.05)
    heap(b,s*1.42,1.07,-1.15,.8,.2,1.35)
    bar(METAL,steel,.018,[s*1.13,1.55,-.2],[s*1.13,2.5,-.2])
    // Arms and rams, to the blade in front and to the tiller behind.
    bar(PAINT,navy,.085,[s*.7,.62,1.9],[s*.86,.5,2.86],8);bar(PAINT,black,.07,[s*.62,1.12,1.95],[s*.66,.98,2.4],8);bar(METAL,bright,.036,[s*.66,.98,2.4],[s*.7,.86,2.88],8)
    bar(PAINT,navy,.075,[s*.55,.72,-2.2],[s*.78,.5,-2.95],8);bar(METAL,bright,.03,[s*.35,1.2,-2.25],[s*.45,.82,-3.05])
    bar(RUBBER,black,.018,[s*.5,1.15,1.98],[s*.52,.72,2.5],5)
    // Mirror on its arm, and the side lamps.
    bar(METAL,black,.016,[s*1.03,2.62,1.45],[s*1.36,2.66,1.68],5);bar(METAL,black,.016,[s*1.05,2.25,1.5],[s*1.36,2.3,1.68],5)
    b.as(PAINT,black,s*1.38,2.47,1.7,.2,.36,.05);b.made=CAB;b.add(new T.PlaneGeometry(.16,.31),'#0d141b',s*1.38,2.47,1.672,0,PI);b.made=0
    light(b,s*.8,1.26,1.99,.26,.13);light(b,s*.88,1.62,-2.3,.13,.09,-1,'#d8261c')
    light(b,s*.55,3.1,-.1,.17,.1,-1)
  }
  // Hull, engine deck behind the cab with its louvres, cooler and silencer.
  b.as(PAINT,navy,0,.72,0,1.9,.5,4.3).as(COAT,navy,0,1.18,-.1,2.1,.5,4.15).as(COAT,deep,0,.98,1.99,2.0,.2,.06)
  b.as(COAT,red,0,1.78,-1.22,1.96,.72,1.96).as(COAT,'#e7ebee',0,1.52,-1.22,1.975,.07,1.975).as(COAT,deep,0,2.16,-1.22,1.8,.05,1.8)
  for(const s of [-1,1]){b.as(GRILLE,black,s*.985,1.78,-1.25,.012,.44,1.3);b.as(METAL,bright,s*.99,2.06,-1.7,.02,.05,.14)}
  b.as(GRILLE,black,0,1.78,-2.206,1.3,.46,.012)
  heap(b,-.2,2.17,-1.35,1.35,.2,1.5)
  bar(METAL,'#5b5048',.075,[.72,2.1,-1.68],[.72,2.85,-1.68],10);bar(METAL,steel,.1,[.72,2.24,-1.68],[.72,2.62,-1.68],10);bar(METAL,'#3a332e',.07,[.72,2.84,-1.68],[.72,2.98,-1.77],8)
  // The cab: lower shell and doors, four leaning posts, glass all round, a thick roof.
  b.as(COAT,red,0,1.66,.75,2.08,.5,1.78).as(COAT,'#e7ebee',0,1.49,.75,2.1,.07,1.8).as(PAINT,navy,0,1.42,1.67,1.9,.1,.06)
  const Y0=1.9,Y1=2.86,w0=1.02,w1=.92,f0=1.63,f1=1.45,r0=-.13,r1=-.06,mid=(Y0+Y1)/2,H=Y1-Y0
  for(const s of [-1,1]){
    bar(PAINT,black,.05,[s*w0,Y0,f0],[s*w1,Y1,f1]);bar(PAINT,black,.05,[s*w0,Y0,r0],[s*w1,Y1,r1]);bar(PAINT,black,.035,[s*(w0+.005),Y0,.52],[s*(w1+.005),Y1,.56])
    const lean=atan2(w0-w1,H)
    glass(b,s*(w0+w1)/2,mid,1.06,1.02,H,s*PI/2,-lean,.05);glass(b,s*(w0+w1)/2,mid,.22,.6,H,s*PI/2,-lean,.02)
    b.as(COAT,deep,s*1.045,1.68,1.03,.012,.4,.86).as(METAL,black,s*1.06,1.8,.7,.03,.035,.16)
    b.as(PAINT,black,s*w0,Y0,.75,.05,.06,1.78).as(METAL,steel,s*1.2,1.32,.95,.3,.03,.4)
  }
  glass(b,0,mid,(f0+f1)/2,1.98,H,0,-atan2(f0-f1,H),.1);glass(b,0,mid,(r0+r1)/2,1.94,H,PI,-atan2(r1-r0,H),.1)
  b.as(PAINT,black,0,Y0,f0,2.04,.07,.06)
  for(const s of [-1,1]){bar(METAL,black,.011,[s*.34,1.93,1.66],[s*.34-.28,2.5,1.555],5);b.as(RUBBER,black,s*.34-.26,2.36,1.6,.016,.62,.016,0,-.18,0,.1)}
  b.as(COAT,red,0,2.93,.68,2.05,.13,1.78).as(PAINT,black,0,2.87,.7,1.98,.05,1.68)
  heap(b,0,2.99,.5,1.85,.17,1.2)
  b.as(PAINT,black,0,3.04,1.44,1.86,.05,.08)
  for(const x of [-.75,-.45,-.15,.15,.45,.75])light(b,x,3.1,1.46,.19,.11)
  bar(METAL,black,.035,[-.78,2.98,.2],[-.78,3.04,.2]);b.made=LAMP;b.add(new T.CylinderGeometry(.055,.065,.12,10),amber,-.78,3.09,.2);b.made=0
  bar(METAL,black,.008,[.84,2.98,.05],[.84,3.19,-.03],4)
  // The blade: one curved sheet, its ribs, wings, polished edge, and the snow it last pushed.
  const curve=[[.12,3.17],[.28,3.08],[.52,3.01],[.8,3.01],[1.0,3.07],[1.1,3.15]]
  for(let i=1;i<curve.length;i++){
    const [y0,z0]=curve[i-1],[y1,z1]=curve[i],l=hypot(y1-y0,z1-z0),a=atan2(z1-z0,y1-y0)
    b.as(COAT,i===1?steel:'#5d666f',0,(y0+y1)/2,(z0+z1)/2,4.3,l+.012,.045,0,a)
    for(const s of [-1,1])b.as(COAT,'#3d464e',s*2.17,(y0+y1)/2,(z0+z1)/2+.01,.05,l+.02,.1,0,a)
    // One sheet: snow hangs over its top edge, not over every fold.
    if(i<curve.length-1)for(const g of b.parts.slice(-3)){const c=g.attributes.craft;for(let k=0;k<c.count;k++)c.setZ(k,50)}
  }
  b.as(METAL,bright,0,.15,3.165,4.32,.08,.03,0,-.5)
  for(let k=0;k<13;k++)b.as(METAL,navy,-1.98+k*.33,.2,3.145,.05,.05,.02,0,-.5)
  for(const x of [-1.7,-1,-.35,.35,1,1.7])b.as(PAINT,navy,x,.6,2.965,.07,.8,.09)
  b.as(PAINT,navy,0,.55,2.93,3.6,.11,.09).as(PAINT,navy,0,.88,2.945,3.6,.09,.07)
  heap(b,.35,.3,3.09,2.7,.26,.2);heap(b,-1.1,1.08,3.13,1.7,.1,.12)
  // Tiller: housing, end plates, the toothed roller under it and the comb that lays the cord.
  b.as(COAT,red,0,.62,-3.15,3.86,.3,.62).as(COAT,deep,0,.78,-3.12,3.7,.05,.5)
  for(const s of [-1,1])b.as(COAT,deep,s*1.93,.42,-3.2,.04,.62,.8).as(METAL,yellow,s*1.945,.62,-3.3,.012,.14,.2)
  bar(METAL,navy,.13,[-1.9,.3,-3.15],[1.9,.3,-3.15],9)
  for(let k=0;k<26;k++){const a=k*2.4;b.as(METAL,steel,-1.8+k*.144,.3+.15*sin(a),-3.15+.15*cos(a),.035,.1,.05,0,PI/2-a)}
  b.as(COAT,black,0,.3,-3.62,3.82,.05,.52,0,-.36)
  for(let k=0;k<44;k++)b.as(RUBBER,tyre,-1.87+k*.087,.13,-3.98,.05,.05,.3,0,-.3)
  heap(b,.5,.77,-3.12,2.3,.2,.5);b.as(PAINT,navy,0,.72,-2.55,.5,.26,.9)
  icicles(b,-1.02,2.12,-2.1,-.4,rng,.22)
  return b.geo()
}
// A fan gun: barrel on a fork, rings of nozzles round its mouth, a fan behind a guard, and
// its own compressor. The mouth is where the spray leaves from (snow-cannon.js), and looks up along it.
export const mouth=[1.715,.76],rise=Math.asin(.31)
export function cannonForm(seed=1){
  const b=new Crafted(),rng=random(seed+7),o=new Crafted(),bar=(k,finish,c,r,p,q,n=7)=>{k.made=finish;k.bar(c,r,p,q,r,n);k.made=0}
  // The barrel along +z from its mouth at the origin.
  const shell=(pts,c,finish)=>{const g=new T.LatheGeometry(pts.map(([r,z])=>new T.Vector2(r,z)),26).rotateX(PI/2);turned(o,g,finish,c,.4,.8)}
  shell([[.33,-.94],[.42,-.96],[.445,-.92],[.445,-.86],[.415,-.8],[.4,-.45],[.4,-.2]],yellow,COAT)
  shell([[.4,-.2],[.43,-.18],[.43,-.03],[.41,0],[.375,0],[.365,-.05]],navy,COAT)
  shell([[.365,-.05],[.35,-.3],[.34,-.9],[.33,-.94]],'#3b434b',METAL)
  for(const [r,z,n] of [[.395,.004,30],[.432,-.07,24],[.432,-.13,24]])for(let k=0;k<n;k++){
    const a=(k+.5*(z<-.1))/n*2*PI;o.made=METAL;o.add(new T.CylinderGeometry(.009,.013,.03,5).rotateX(z<0?0:PI/2).rotateZ(z<0?a-PI/2:0),bright,r*cos(a),r*sin(a),z);o.made=0
  }
  // Fan, its motor and the vanes that straighten the air, seen down the barrel.
  o.made=COAT;o.add(new T.CylinderGeometry(.12,.13,.5,14).rotateX(PI/2),navy,0,0,-.55);o.add(new T.SphereGeometry(.12,12,6,0,2*PI,0,PI/2).rotateX(PI/2),steel,0,0,-.3);o.made=0
  for(let k=0;k<7;k++){const a=k/7*2*PI;o.made=METAL;o.add(new T.BoxGeometry(.23,.1,.012).rotateX(.7).translate(.22,0,0).rotateZ(a),steel,0,0,-.72);o.add(new T.BoxGeometry(.24,.012,.22).translate(.225,0,0).rotateZ(a+.3),steel,0,0,-.42);o.made=0}
  o.made=METAL
  for(const r of [.12,.22,.32,.41])o.add(new T.TorusGeometry(r,.007,4,22),steel,0,0,-.965)
  for(let k=0;k<8;k++){const a=k*PI/8;o.bar(steel,.007,[-.42*cos(a),-.42*sin(a),-.965],[.42*cos(a),.42*sin(a),-.965],.007,4)}
  o.made=0
  o.as(METAL,black,0,.41,-.55,.05,.05,.3).as(LAMP,lens,0,.47,-.2,.13,.09,.05).as(COAT,black,0,.47,-.25,.17,.13,.07)
  b.add(o.geo().rotateX(-rise),null,0,...mouth)
  const P=(r,z)=>[mouth[0]+z*.31+r*.95,mouth[1]+z*.95-r*.31],[hy,hz]=P(0,-.5)
  heap(b,0,...P(.375,-.62),.5,.13,.5,-rise)
  // Ice under the lip, grown the way it drips.
  b.made=SNOW;for(let k=0;k<9;k++){const a=-PI/2+(k-4)*.17,l=.06+.2*rng()**2,[y,z]=P(.42*sin(a),-.03);b.add(new T.ConeGeometry(.016+.03*l,l,5,1,true).rotateX(PI),'#d6e9f6',.42*cos(a),y-l/2,z)};b.made=0
  // Fork, turntable, column and frame on two wheels and a stand.
  for(const s of [-1,1]){bar(b,COAT,yellow,.032,[s*.47,hy,hz],[s*.4,1.0,.06]);bar(b,COAT,yellow,.032,[s*.4,1.0,.06],[0,.86,0]);b.made=METAL;b.add(new T.CylinderGeometry(.06,.06,.07,10).rotateZ(PI/2),steel,s*.465,hy,hz);b.made=0}
  bar(b,METAL,bright,.022,[0,.95,-.2],[0,hy-.37,hz-.02]);b.made=METAL;b.add(new T.CylinderGeometry(.17,.17,.05,16),steel,0,.85,0);b.made=0
  bar(b,COAT,navy,.075,[0,.36,0],[0,.86,0],10)
  b.as(COAT,yellow,0,.4,0,.72,.09,.62).as(COAT,yellow,0,.4,.36,.09,.08,.5)
  for(const s of [-1,1])wheel(b,s*.41,.25,0,.235,.13,s)
  bar(b,METAL,steel,.022,[0,.05,.58],[0,.46,.58]);b.as(METAL,steel,0,.03,.58,.16,.03,.16)
  // Compressor and control box, with its lit display and the hoses.
  b.as(COAT,navy,-.19,.64,-.2,.3,.36,.26).as(GRILLE,black,-.19,.64,-.335,.22,.22,.012).as(COAT,'#dfe4e8',.21,.68,-.18,.26,.42,.2).as(CAB,'#0d141b',.21,.76,-.284,.15,.09,.01).as(LAMP,'#56d08a',.14,.6,-.286,.02,.02,.012).as(LAMP,'#d8261c',.28,.6,-.286,.02,.02,.012)
  for(const [x,c,r] of [[-.1,'#1b1e22',.02],[.05,'#2b4a7a',.026]]){b.made=RUBBER;b.add(new T.TubeGeometry(new T.CatmullRomCurve3([[x,.62,-.26],[x*2,.3,-.4],[x,.05,-.42],[x+.2,.04,-.3],[x+.1,.1,-.1]].map(p=>new T.Vector3(...p))),14,r,6),c);b.made=0}
  heap(b,-.19,.82,-.2,.3,.08,.26);heap(b,.21,.89,-.18,.26,.07,.2)
  // For whoever skis into it: a mattress round the frame, under the control box.
  padding(b,.519,.07,.60,seed*.37+.3,'#e2551f',16,1,0,.045)
  return b.geo()
}
// The patrol's snowmobile, for rescue.js: nose to -z there, as its plain one is.
export function snowmobileForm(){
  const b=new Crafted(),rng=random(5),bar=(finish,c,r,p,q,n=6)=>{b.made=finish;b.bar(c,r,p,q,r,n);b.made=0}
  track(b,0,.4,[[.95,.27,.13],[.62,.17,.12],[-.02,.17,.12],[-.3,.3,.13]],30,rng)
  for(const z of [.85,.55,.25,-.05])for(const s of [-1,1])wheel(b,s*.2,.17,z,.09,.04,s)
  // Tunnel, quilted seat, rack and flap.
  b.as(METAL,black,0,.5,.42,.46,.12,1.4).as(PAINT,red,-.25,.42,.3,.03,.2,1.1).as(PAINT,red,.25,.42,.3,.03,.2,1.1)
  b.as(VINYL,black,0,.68,.32,.36,.2,1.0).as(VINYL,'#2b3440',0,.78,.72,.3,.1,.34)
  bar(METAL,steel,.014,[-.2,.66,.9],[-.2,.66,1.2]);bar(METAL,steel,.014,[.2,.66,.9],[.2,.66,1.2]);bar(METAL,steel,.014,[-.2,.66,1.2],[.2,.66,1.2]);b.as(RUBBER,black,0,.38,1.14,.36,.32,.02,0,-.2)
  b.as(LAMP,'#d8261c',0,.62,1.13,.2,.05,.02)
  // Bonnet in three facets, its vents, screen, lamp and bars.
  const nose=(y,w0,w1,h,z0,z1,c)=>{const g=new T.BoxGeometry(1,h,z1-z0),p=g.attributes.position;for(let i=0;i<p.count;i++){const front=p.getZ(i)<0;p.setX(i,p.getX(i)*(front?w0:w1));if(front&&p.getY(i)>0)p.setY(i,p.getY(i)-h*.42)}g.computeVertexNormals();b.made=COAT;b.add(g,c,0,y,(z0+z1)/2);b.made=0}
  nose(.56,.46,.8,.4,-1.28,-.28,red);nose(.3,.4,.62,.2,-1.2,-.2,black);nose(.79,.3,.56,.12,-.86,-.26,deep)
  for(const s of [-1,1])b.as(GRILLE,black,s*.36,.58,-.55,.02,.14,.3,0,0,s*.13)
  b.as(LAMP,lens,0,.6,-1.27,.3,.07,.03)
  glass(b,0,.96,-.6,.56,.36,PI,-.55,.09)
  glass(b,0,.96,-.594,.56,.36,0,.55,.09)
  bar(METAL,black,.022,[0,.8,-.46],[0,1.03,-.34]);bar(METAL,black,.014,[-.34,1.05,-.28],[.34,1.05,-.28]);for(const s of [-1,1])bar(RUBBER,black,.022,[s*.24,1.05,-.28],[s*.38,1.04,-.25])
  // Skis on their legs, and running boards caked with snow.
  for(const s of [-1,1]){
    b.as(PAINT,black,s*.48,.05,-1.05,.13,.035,1.1).as(PAINT,black,s*.48,.12,-1.66,.13,.03,.24,0,.6).as(METAL,steel,s*.48,.02,-1.0,.02,.03,.7)
    bar(PAINT,navy,.026,[s*.48,.08,-1.02],[s*.36,.44,-.9]);bar(METAL,bright,.02,[s*.46,.2,-.99],[s*.3,.6,-.8]);bar(PAINT,navy,.02,[s*.46,.14,-1.0],[s*.2,.26,-.8])
    b.as(METAL,black,s*.36,.27,.15,.22,.03,1.0);heap(b,s*.38,.315,.3,.15,.07,.6)
  }
  heap(b,.02,.81,.2,.3,.07,.46)
  return b.geo()
}
