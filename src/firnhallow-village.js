// Firnhallow's village shares its timber and masonry with Tarnholt. Only the
// High/Ultra close batch asks for these homes; the physics plan stays original.
import * as T from 'three'
import {Crafted,WOOD,STONE,SNOW,METAL,LAMP,roofSnow,icicles,homeMaterial,villageWalls} from './homestead.js'
import {random} from './trails.js'
import {dressFirnWalls} from './firnhallow-house-sides.js'
const {PI,sin,cos,min,max}=Math
const snow='#eef2f6',oak='#604531',granite='#8b8982',ink='#33424b',bronze='#927443'
const homes=[
  ['timber','cross','#846144','#4c5547','#8c8479','#514d49',3.64,1.71,'timberFrame'],
  ['stucco','hip','#cdbfa3','#606f5c','#86877a','#56564e',4.22,1.40,'balcony'],
  ['boards','mansard','#976d52','#6e463d','#847f77','#535960',3.62,1.90,'dormers'],
  ['stone','gable','#a49b8c','#59716f','#817b72','#515d5c',3.83,1.64,'porch']
]
export const firnStyle=(x,d)=>Math.abs((Math.imul(x|0,17)^Math.imul(d|0,31))>>>1)%4
export function firnHome(h,ground){
  const {x,y,d,scale:s,yaw:a}=h,seed=Math.round(x*7+d*3),rnd=random(seed),k=firnStyle(x,d)
  const [style,roof,wall,trim,stone,top,wallH,lift,signature]=homes[k],hx=3.19,hz=2.88,b=new Crafted()
  // Real ground under every corner, not the height of the doorway extrapolated across the slab.
  const floor=(u,v)=>(ground(x+s*(u*cos(a)+v*sin(a)),-d+s*(v*cos(a)-u*sin(a)))-y)/s
  let low=-.28
  for(const u of [-hx,0,hx])for(const v of [-hz,0,hz])low=min(low,floor(u,v)-.15)
  b.as(STONE,stone,0,(low+.45)/2,0,6.92,.45-low,6.75)
  villageWalls(b,{style,roof,wall,trim,stone,top,hx,hz,wallH,lift,signature},'home',seed,true)
  dressFirnWalls(b,{hx,hz,wallH,trim,seed,floor,k})
  // Shutters beside the glazed opening on the gable. Some are fastened half closed.
  for(const u of [-hx*.54,hx*.54])for(const f of [-1,1]){
    const v=u+f*.83;b.as(WOOD,trim,v,1.62,hz+.081,.42,1.30,.068)
    for(const j of [-.36,.36])b.as(METAL,'#495052',v,1.62+j,hz+.129,.37,.044,.027)
    if((seed&7)===1&&u<0&&f>0)b.as(LAMP,'#ffdc92',u+.18,1.62,hz+.154,.25,.8,.012)
  }
  const side=rnd()<.5?1:-1
  for(let row=0;row<3;row++)for(let j=0;j<7-row%2;j++){
    const z=-.88+j*.26+(row%2)*.13,yy=.12+max(.18,floor(side*3.36,z))+.19*row
    b.bar(row%2?'#654b36':'#7c5b3c',.132,[side*3.03,yy,z],[side*(3.44+.045*rnd()),yy,z],.112,7)
  }
  icicles(b,3.46*side,wallH+.15,-2.6,-1.65,rnd,.48)
  // The waist-high plinth fills the old envelope. Any projecting timber at
  // ski height (including shutters and split firewood) remains inside it.
  return b.geo()
}
const arch=(w,h)=>{const s=new T.Shape(),r=w/2;s.moveTo(-r,0);s.lineTo(r,0);s.lineTo(r,h-r);s.absarc(0,h-r,r,0,PI,false);s.closePath();return new T.ShapeGeometry(s,12)}
function portal(b,x,y,z,a,w,h,door=false){
  const o=new Crafted(),r=w/2,t=door?.18:.11
  o.add(arch(w,h),door?'#503b2a':'#54636c')
  for(const s of [-1,1])o.as(STONE,'#a7a296',s*(r+t*.47),(h-r)/2,.035,t,h-r,.16)
  for(let i=0;i<9;i++){
    const A=(i+.5)*PI/9;o.as(STONE,i%3?'#b6b0a3':'#9c998f',(r+t/2)*cos(A),h-r+(r+t/2)*sin(A),.06,(r+t/2)*PI/9+.006,t,.18,0,0,0,A-PI/2)
  }
  if(door){
    for(let j=0;j<8;j++){const u=(j-3.5)*w/8,H=h-r+Math.sqrt(r*r-u*u)-.035;o.as(WOOD,j%2?oak:'#70513a',u,H/2,.02,w/8-.015,H,.035)}
    for(const Y of [.49,1.43])for(const s of [-1,1])o.as(METAL,ink,s*.51*r,Y,.059,r*.78,.065,.038)
    o.add(new T.TorusGeometry(.076,.016,5,12),bronze,.13,1.08,.092)
  }else{
    o.as(METAL,'#a8a299',0,(h-.04)/2,.039,.052,h-.04,.043)
    for(const Y of [.32*h,.68*h])o.as(METAL,'#81847e',0,Y,.041,w-.06,.05,.04)
  }
  b.add(o.geo(),null,x,y,z,0,a)
}
function clock(b,z,y,a){
  const o=new Crafted(),rim=1.04
  for(const [r,c,Z] of [[rim,'#735f48',0],[.94,'#d2cbb5',.033],[.81,'#e0dac4',.045]])o.add(new T.CircleGeometry(r,44),c,0,0,Z)
  for(let j=0;j<12;j++){const t=j*PI/6;o.as(METAL,ink,.77*sin(t),.77*cos(t),.059,.045,j%3?.118:.208,.038,0,0,0,-t)}
  o.bar(ink,.040,[0,0,.10],[-.37,.32,.10],.036).bar(ink,.022,[0,0,.113],[.26,.65,.113],.023)
  b.add(o.geo(),null,1.84*sin(a),y,z+1.84*cos(a),0,a)
}
export function firnChurch(q,ground){
  const b=new Crafted(),{x,d,a}=q,y=ground(x,-d),white='#e6dfcf',wd=3.89,len=7.89,z0=-.46,top=5.3,roof=8.12
  const v=z0+len,threshold=ground(x+8.4*sin(a),-d+8.4*cos(a))-y+.54
  b.as(STONE,granite,0,-.37,-.55,7.98,2.91,16.02).as(STONE,white,0,2.93,z0,wd*2,4.74,2*len)
  for(const f of [-1,1])b.as(STONE,granite,f*2.51,threshold*.5-.46,8.00,2.94,threshold+.92,1.09)
  // The old collider is a rectangle. At ski height it is closed on four
  // sides, including under the door steps; nothing projects onto the piste.
  for(const f of [-1,1])for(let k=0;k<12;k++)b.as(STONE,k%3?'#989487':'#7f827d',f*3.925,.67,(k-5.5)*1.36,.10,.38,1.32)
  for(const end of [-1,1]){
    const s=new T.Shape();s.moveTo(-wd,0);s.lineTo(wd,0);s.lineTo(0,roof-top);s.closePath()
    b.add(new T.ShapeGeometry(s),white,0,top,z0+end*len,0,end<0?PI:0)
  }
  const pitch=(roof-top)/wd
  for(const f of [-1,1]){
    b.as(WOOD,oak,f*2.04,roof-2.04*pitch,z0,4.12*Math.hypot(1,pitch),.18,2*len+.53,0,0,0,-f*Math.atan(pitch))
    for(const z of [-5.6,-1.9,1.9,5.3])portal(b,f*(wd+.008),1.8,z,f*PI/2,1.05,2.42)
  }
  roofSnow(b,4.12,roof+.11,pitch,2*len+.55,.29,random(53))
  for(let i=0;i<3;i++){
    const Z=v+.91-i*.34,cap=threshold-.17*(2-i)
    b.as(STONE,i%2?'#939087':granite,0,cap-.41,Z,2.15,.82,.38)
  }
  portal(b,0,threshold,v+.012,0,1.70,2.67,true)
  const z=4.95;b.as(STONE,white,0,7.42,z,3.63,5.66,3.63).as(STONE,granite,0,10.26,z,3.9,.21,3.9)
  for(const f of [0,PI/2,PI,-PI/2])clock(b,z,8.96,f)
  // Recess is open on four sides: oak posts, bell yoke, bronze lip and clapper.
  for(const u of [-1.57,1.57])for(const v of [-1.57,1.57])b.as(WOOD,'#6e5d49',u,11.65,z+v,.40,2.67,.40)
  b.as(WOOD,oak,0,12.71,z,3.44,.28,.30)
  b.add(new T.LatheGeometry([[.09,.64],[.35,.53],[.46,.20],[.53,-.28],[.68,-.42],[.71,-.50],[.59,-.51]].map(([r,y])=>new T.Vector2(r,y)),20),bronze,0,11.86,z)
  b.bar(ink,.06,[0,11.22,z],[0,11.89,z]).oval(bronze,0,11.2,z,.105,.14,.105)
  b.as(WOOD,'#584b3d',0,13.05,z,4.18,.36,4.18).as(SNOW,snow,0,13.24,z,4.23,.10,4.23)
  // Overlapping courses and staggered joints, not a solid brown cone with a white cap.
  const n=18,start=13.29,H=7.65
  for(let k=0;k<n;k++){
    const u=k/n,v=(k+1)/n,R=2.15*(1-u),r=2.15*(1-v)
    for(let j=0;j<4;j++){
      const num=max(1,Math.round(2*R/.46)),ang=j*PI/2,pos=[],col=[],idx=[]
      for(let t=0;t<num;t++){
        const l=-1+2*t/num+(t?.008:0),h=-1+2*(t+1)/num,i=pos.length/3
        const iced=j===0&&k>3&&((t+k*3)%7>0||k>17)||j===3&&k>9&&t<num*.46
        const c=new T.Color(iced?snow:['#604f41','#6c5b4a','#766253','#554b43'][(t+3*k+j)%4])
        for(const [X,Y,Z] of [[l*R,start+H*u,R+.022],[h*R,start+H*u,R+.022],[l*r,start+H*v,r],[h*r,start+H*v,r]]){pos.push(X,Y,Z);col.push(c.r,c.g,c.b)}
        idx.push(i,i+1,i+2,i+1,i+3,i+2)
      }
      const g=new T.BufferGeometry().setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeVertexNormals();b.add(g,null,0,0,z,0,ang)
    }
  }
  b.bar(bronze,.038,[0,start+H-.06,z],[0,start+H+.96,z]).as(METAL,bronze,0,start+H+.60,z,.56,.064,.065)
  const g=b.geo().rotateY(a).translate(x,y,-d);g.computeBoundingSphere();return g
}
// mark geometry is baked into world coordinates. Free the detailed replacement
// on a tier drop (including entry into VR), restoring the very same stock mesh.
export function churchTier(mark,c,ground,tier){
  if(!mark)return
  const data=mark.userData
  if(tier&&!data.stock){data.stock=[mark.geometry,mark.material];mark.geometry=firnChurch(data.church,ground);mark.material=homeMaterial(c)}
  else if(!tier&&data.stock){mark.geometry.dispose();mark.material.dispose();[mark.geometry,mark.material]=data.stock;delete data.stock}
}
