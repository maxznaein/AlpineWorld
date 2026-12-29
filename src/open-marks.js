// What stands on an open mountain and nowhere else (open-ground.js `blocks`): the ice of a glacier, a frozen waterfall, a
// village church, a cross on a pass, an arch of rock, a lighthouse, a jetty and its boats. Each kind is one mesh; `form`
// says which shape an item takes, and one without is only solid. Below them the sea, where there is one.
import * as T from 'three'
import {Parts,group} from './mesh.js'
import {hash} from './furniture-form.js'
import {rockMaterial} from './rock-forms.js'
const {cos,sin,max,PI,round}=Math
const snow='#f3f8fd',ringed=13,floors=6

// One tower of glacier ice inside the box (rx, rz) round the local place (u0, v0): fluted walls that break off in ledges, a
// ragged top with the snow of the winter on it, and a drift round its foot. `ice` is 1 on ice and 0 on snow, `deep` how blue.
function tower(o,q,u0,v0,rx,rz,h,seed,ground){
  const co=cos(q.a),si=sin(q.a),lu=.1*h*(hash(seed,2)-.5),lv=.16*h*(hash(seed,3)-.3),at=(u,v)=>[q.x+u*co+v*si,-q.d+v*co-u*si],y0=ground(...at(u0,v0))
  const edge=Array.from({length:ringed},(_,k)=>{
    const t=k/ringed*2*PI,c=cos(t),s=sin(t),r=(Math.abs(c/rx)**4+Math.abs(s/rz)**4)**-.25
    return {c:c*r,s:s*r,flute:.86+.14*hash(seed,k)-.1*(k%3===seed%3),top:h*(1-.3*hash(k>>1,seed+5)-.1*hash(k,seed+6))}
  })
  const ledge=[hash(seed,11),.35+.5*hash(seed,12)]
  const put=(u,y,v,ice,deep)=>{const [x,z]=at(u,v);o.P.push(x,y,z);o.A.push(ice,deep);return o.P.length/3-1}
  const ring=(f,ice)=>edge.map((e,k)=>{const [w,y,deep]=f(e,k),t=max(0,y-y0)/h;return put(u0+e.c*w+lu*t,y,v0+e.s*w+lv*t,ice,deep)})
  const sheet=rows=>{for(let i=0;i+1<rows.length;i++)for(let a=0;a<ringed;a++){const b=(a+1)%ringed;o.I.push(rows[i][a],rows[i+1][a],rows[i][b],rows[i][b],rows[i+1][a],rows[i+1][b])}}
  const foot=e=>{const [x,z]=at(u0+e.c,v0+e.s);return ground(x,z)}
  const wall=(e,k,t)=>e.flute*(1-.1*t-.12*t**3-(t>ledge[0])*.05-(t>ledge[1])*.08+.07*(hash(seed+k,round(t*floors))-.5))
  sheet(Array.from({length:floors+1},(_,i)=>ring((e,k)=>{const t=i/floors,y=foot(e)-.8;return [wall(e,k,t),y+(y0+e.top-y)*t,(1-t)*.75+.5*(1-e.flute)/.24]},1)))
  const crown=(w,up)=>ring((e,k)=>[wall(e,k,1)*w,y0+e.top*(w>.9?1:.35+.65*w)+h*(w>.9?0:.65*(1-w)*.72)+up,0],0),tip=[crown(1.02,-.12),crown(1.03,.16),crown(.72,.36),crown(.36,.42)]
  sheet(tip);const mid=put(u0+lu,y0+h*.72+.45,v0+lv,0,0);for(let a=0;a<ringed;a++)o.I.push(tip[3][a],mid,tip[3][(a+1)%ringed])
  const drift=k=>.45+.3*sin(k/ringed*2*PI+seed)+.2*hash(k,seed)
  sheet([[1.42,-.3],[1.28,.06],[1.13,.34],[1.01,.78],[.9,1.25]].map(([w,up])=>ring((e,k)=>[w+(w>1.1?.12*(hash(seed,k+20)-.5):0),foot(e)+up*(up<0?1:1.3*drift(k)),0],0)))
}
function serac(o,q,ground){
  const {hx,hz,h,seed}=q,s=hash(seed,1)<.5?-1:1
  if(q.whole)return tower(o,q,0,0,hx,hz*1.04,h,seed,ground)
  tower(o,q,-.3*s*hx,.12*hz,.68*hx,.84*hz,h,seed,ground);tower(o,q,.46*s*hx,-.1*hz,.5*hx,.72*hz,h*(.45+.35*hash(seed,4)),seed+1,ground)
  if(hash(seed,5)>.4)tower(o,q,.05*s*hx,-.66*hz,.4*hx,.3*hz,h*(.25+.25*hash(seed,6)),seed+2,ground)
}
// Water frozen on its way down a rock face: pillars that have grown into each other, some of them broken off half way.
function pipes(o,q,ground){
  const {hx,seed}=q,co=cos(q.a),si=sin(q.a),n=round(hx*2.1),sides=7,rows=9
  for(let k=0;k<n;k++){
    const u=((k+.5)/n*2-1)*hx+.7*(hash(seed,k)-.5),r=.45+.8*hash(k,seed)**1.5,t0=hash(k,seed+9)<.3?.3+.4*hash(k,seed+8):0,rings=[]
    for(let i=0;i<=rows;i++){
      // From the foot (5 m out) up over the brim, and the ground there.
      const f=i/rows,t=t0+(1-t0)*f,v=5.5-13*t,x=q.x+u*co-v*si,z=-q.d-v*co-u*si,y=ground(x,z)+.55*r,w=r*(t0?.1+.9*f:1.35-.5*f),out=1.3*sin(PI*t)
      rings.push(Array.from({length:sides},(_,j)=>{
        const a=-j/sides*2*PI,g=w*(1+.4*(hash(k*9+i,j)-.5)),c=cos(a)*g,s=sin(a)*g*.8
        o.P.push(x+c*co-(out+s)*si,y+s,z-c*si-(out+s)*co);o.A.push(t>.96?0:1,.6*hash(k+i,j)+.3*(1-t));return o.P.length/3-1
      }))
    }
    for(let i=0;i<rows;i++)for(let j=0;j<sides;j++){const b=(j+1)%sides;o.I.push(rings[i][j],rings[i+1][j],rings[i][b],rings[i][b],rings[i+1][j],rings[i+1][b])}
  }
  // Under the rock, so out of sight: the ground throws no shadow, and the sun would shine through between the pillars.
  const wide=round(hx)+1,n0=o.P.length/3
  for(let k=0;k<wide;k++)for(let i=0;i<7;i++){const u=2*k-hx,v=4-2*i,x=q.x+u*co-v*si,z=-q.d-v*co-u*si;o.P.push(x,ground(x,z)-.5,z);o.A.push(0,0);if(k&&i){const a=n0+7*k+i;o.I.push(a-8,a-7,a-1,a-1,a-7,a)}}
}
// Whitewashed, with a shingled spire: the one roof that shows over the others.
function church(b,{x,d,a},ground){
  const e=new Parts(),wall='#ece6da',stone='#8d8a86',shingle='#4b3a30',wood='#6b4630',glow='#ffd497'
  e.block(stone,0,-1.2,0,7.6,4,13.4).block(wall,0,3,0,7,5,12.8)
  for(let j=0;j<8;j++)e.block(wall,0,5.65+.42*j,0,7-7*j/8,.44,12.7)
  for(const s of [-1,1]){
    e.block(shingle,2.02*s,7.35,0,5.6,.2,13.8,0,0,0,-s*.76).block(snow,2.06*s,7.62,0,5.5,.42,13.6,.14,0,0,-s*.76)
    for(const z of [-3.6,-.4,2.8])e.block(wood,3.52*s,3.4,z,.1,2.5,1.1).block(glow,3.56*s,3.4,z,.08,2.2,.8)
  }
  e.block(stone,0,-1.2,7.9,4.3,4,4.3).block(wall,0,6.6,7.9,3.9,12.4,3.9)
  for(const s of [-1,1])for(const [u,v,w,t] of [[0,1.98,1,.08],[1.98,0,.08,1]])e.block('#2b3036',u*s,11,7.9+v*s,w,1.9,t).block(shingle,u*s,8.7,7.9+v*s*1.01,w*.9,.9,t)
  e.block(wood,0,1.35,9.9,1.5,2.7,.12).block(snow,0,12.95,7.9,4.5,.3,4.5)
  const spire=new T.ConeGeometry(2.95,8.6,4,1,true).rotateY(PI/4);e.add(spire,shingle,0,17.3,7.9)
  const cap=new T.ConeGeometry(2.99,5.6,4,1,true).rotateY(PI/4+.02);cap.scale(.68,1,.68);e.add(cap,snow,0,18.95,7.86)
  e.bar('#d9b45a',.05,[0,21.4,7.9],[0,23,7.9]).block('#d9b45a',0,22.45,7.9,.7,.09,.09)
  b.add(e.geo(),null,x,ground(x,-d),-d,0,a)
}
// Two weathered beams with the rime the wind has built on one side, guyed against it.
function cross(b,{x,d,a,h},ground){
  const e=new Parts(),wood='#5b4a3d',y=ground(x,-d)
  e.block(wood,0,h/2-.3,0,.3,h+.6,.3).block(wood,0,h*.72,0,2.5,.28,.26)
  // Rime grows into the wind in feathers, longest up where most of it blows.
  const feather=(x,y,z,l,u,v,w)=>e.bar(snow,.075,[x,y,z],[x-l*u,y+l*w,z-l*v],.012,5)
  for(let k=0;k<90;k++){const t=k/89;feather(-.1,.55+(h-.6)*t,.26*(hash(k,5)-.5),(.12+.26*t)*(.5+hash(k,3)),1,.7*(hash(k,7)-.5),.45*(hash(k,9)-.35))}
  for(let k=0;k<60;k++){const t=k/59*2-1;if(Math.abs(t)>.1)feather(1.2*t,h*.72+.24*(hash(k,15)-.5),-.08,.12+.22*hash(k,13),.35+.5*hash(k,17),1,.4*(hash(k,19)-.35))}
  e.block(snow,0,h*.72+.19,0,2.5,.12,.3,.05).block(snow,0,h+.06,0,.36,.14,.36,.05)
  for(const [u,v] of [[2.6,1.6],[-2.6,1.6],[0,-2.9]])e.bar('#39424b',.012,[0,h*.8,0],[u,-.3,v],.012,4)
  for(let k=0;k<16;k++){
    const t=k*2.4,far=k<9?.78:.4,w=.24+.16*hash(k,21),u=far*cos(t),v=far*sin(t),up=(k<9?.08:.4)+.1*hash(k,23)
    e.oval(['#6b655f','#87807a','#77726c'][k%3],u,up,v,w,w*.72,w*.86,hash(k,25),t,hash(k,27),0).oval(snow,u,up+w*.5,v,w*.8,w*.34,w*.7,0,t,0,6)
  }
  b.add(e.geo(),null,x,y,-d,0,a)
}
// A hole worn through a fin of rock: a bent pillar with both feet in the slope, the one much stouter than the other, in the
// stone of the boulders (rock-forms.js): stoneAt its place in the beds, stoneEdge how high above the snow.
function arch({x,d,a,span,tall},ground){
  const n=44,m=22,P=[],C=[],A=[],E=[],I=[],co=cos(a),si=sin(a),low=max(...[-1,1].map(s=>ground(x+s*span*co,-d-s*span*si)))
  const lump=(u,v,w)=>sin(u*1.3+2*sin(v*.9+w))*sin(w*1.1-v*.7+u*.3)
  for(let i=0;i<=n;i++){
    const t=PI*i/n,c=cos(t),u=-c*span,y=i&&i<n?low+sin(t)**.7*tall:low-6,thick=2.3+(c>0?1.2:2.6)*Math.abs(c)**1.4+.5*sin(5*t+1)*sin(t)
    for(let k=0;k<m;k++){
      const g=k/m*2*PI,q=[u-c*cos(g)*thick,y+sin(t)*cos(g)*thick,sin(g)*thick*.9],bed=Math.floor(q[1]*.8+.25*q[0]),r=1+.27*lump(q[0]*.33,q[1]*.31,q[2]*.33)+.11*lump(q[0]*1.1+3,q[1]*1.2,q[2]*1.1)+.16*(hash(bed,7)-.5)
      const U=u-c*cos(g)*thick*r,V=sin(g)*thick*.9*r,X=x+U*co+V*si,Z=-d-U*si+V*co,Y=y+sin(t)*cos(g)*thick*r
      P.push(X,Y,Z);C.push(1,1,1);A.push(U*.4,Y*.42+.12*U,V*.4,1.35);E.push(0,Math.min(1,(Y-ground(X,Z))/2))
      if(i<n){const o=i*m+k,l=i*m+(k+1)%m;I.push(o,l,o+m,l,l+m,o+m)}
    }
  }
  const g=new T.BufferGeometry();for(const [name,v,z] of [['position',P,3],['color',C,3],['stoneAt',A,4],['stoneEdge',E,2]])g.setAttribute(name,new T.Float32BufferAttribute(v,z))
  g.setIndex(I);g.computeVertexNormals();return g
}
// Snow the wind has packed against both feet of the arch, along the line where the drawn rock leaves the snow.
function footing(o,{x,d,a,span},rock,ground){
  const n=26,p=rock.attributes.position,m=22,edge=[-1,1].map(s=>({X:x+s*span*cos(a),Z:-d-s*span*sin(a),r:Array(n).fill(0)}))
  for(let i=0;i+m<p.count;i++){
    const h=k=>p.getY(k)-ground(p.getX(k),p.getZ(k)),h0=h(i),h1=h(i+m);if((h0>.2)===(h1>.2))continue
    const t=(.2-h0)/(h1-h0),X=p.getX(i)+t*(p.getX(i+m)-p.getX(i)),Z=p.getZ(i)+t*(p.getZ(i+m)-p.getZ(i))
    for(const e of edge){const l=Math.hypot(X-e.X,Z-e.Z),k=round((Math.atan2(Z-e.Z,X-e.X)/(2*PI)+1)*n)%n;if(l<span)e.r[k]=max(e.r[k],l)}
  }
  for(const [q,{X,Z,r}] of edge.entries()){
    const full=r.map((v,k)=>{for(let j=1;!v&&j<n;j++)v=r[(k+j)%n]||r[(k-j+n)%n];return v}),first=o.P.length/3,rows=[[-.9,1.5],[-.1,.95],[.4,.5],[1.1,.16],[2,-.2]]
    for(const [out,up] of rows)for(let k=0;k<n;k++){
      const t=k/n*2*PI,l=(full[(k+n-1)%n]+2*full[k]+full[(k+1)%n])/4+out*(1+.5*sin(3*t+q)),u=X+l*cos(t),v=Z+l*sin(t)
      o.P.push(u,ground(u,v)+up*(up<0?1:.55+.4*sin(2*t+1+q)+.25*hash(k,q)),v);o.A.push(0,0)
    }
    for(let i=0;i+1<rows.length;i++)for(let k=0;k<n;k++){const A=first+i*n+k,B=first+i*n+(k+1)%n;o.I.push(A,B,A+n,B,B+n,A+n)}
  }
}
// Banded red and white, with the keeper's store against it.
function lighthouse(b,{x,d,a},ground){
  const e=new Parts(),white='#e9e7e1',red='#a3322a',stone='#6f716f',iron='#2c3238',up=(c,r0,r1,h,y,n=20)=>e.add(new T.CylinderGeometry(r1,r0,h,n),c,0,y+h/2,0)
  up(stone,3.3,3.1,4,-2.6)
  for(let k=0;k<5;k++)up(k%2?red:white,2.45-.17*k,2.28-.17*k,2.6,1.4+2.6*k)
  up(iron,2.35,2.35,.18,14.4);up(iron,1.3,1.3,.5,14.5);up('#ffe7ac',1.02,1.02,1.7,15,12);up(red,1.45,.12,1.3,16.7)
  for(let k=0;k<12;k++){const t=k/12*2*PI;e.bar(iron,.03,[2.2*cos(t),14.5,2.2*sin(t)],[2.2*cos(t),15.5,2.2*sin(t)],.03,4);if(k%2)e.bar(iron,.05,[1.05*cos(t),15,1.05*sin(t)],[1.05*cos(t),16.7,1.05*sin(t)],.05,4)}
  e.add(new T.TorusGeometry(2.2,.035,5,28).rotateX(PI/2),iron,0,15.5,0);up(snow,2.3,2.2,.16,14.56);up(snow,1.2,.1,.95,17.18)
  for(const y of [4,8,11.6])e.block(iron,0,y,2.36-.066*(y-1.4),.55,.9,.12)
  e.block(iron,0,2.3,2.42,.95,1.9,.16).block(white,-4.2,1.1,0,4.4,4,3.6)
  for(const s of [-1,1])e.block(red,-4.2,3.75,1.05*s,4.8,.16,2.5,0,s*.52).block(snow,-4.2,3.97,1.08*s,4.7,.34,2.4,.12,s*.52)
  e.block(iron,-4.2,1.7,1.82,.8,1,.06)
  b.add(e.geo(),null,x,ground(x,-d),-d,0,a)
}
// Timber on piles, out into deep water, with a crane, crates and bollards.
function jetty(b,{x,d,a,hz},ground,sea){
  const e=new Parts(),wood='#6d5a49',grey='#7d7266',tar='#2a2724'
  for(let k=0;k<hz*2/.5;k++)e.block(k%3?wood:grey,0,0,-hz+.25+.5*k,4.6,.12,.44)
  for(let z=-hz+1;z<=hz;z+=4)for(const s of [-1,1])e.bar(tar,.17,[2.1*s,-6,z],[2.1*s,.75,z],.15,7).oval(snow,2.1*s,.76,z,.36,.14,.36,0,0,0,6)
  for(const s of [-1,1])e.block(tar,2.1*s,-.22,0,.24,.3,hz*2).block(snow,1.9*s,.09,0,.7,.1,hz*2-.6,.04)
  // The way ashore: the same deck, down over the ice until it lies on the beach. No rider gets that far, so it stops nobody.
  const land=19.5,end=ground(x,hz+land-d)-sea-1.35+.12,down=v=>end*v/land
  for(let k=0;k<land*2;k++)e.block(k%3?wood:grey,0,down(.5*k+.25),hz+.25+.5*k,4.6,.12,.44)
  for(const s of [-1,1]){
    e.bar(tar,.14,[2.1*s,-.22,hz],[2.1*s,end-.22,hz+land],.14,4).bar(snow,.11,[2*s,.07,hz],[2*s,end+.07,hz+land],.11,5)
    for(let v=3;v<land;v+=4)e.bar(tar,.17,[2.1*s,-4,hz+v],[2.1*s,down(v)+.75,hz+v],.15,7).oval(snow,2.1*s,down(v)+.76,hz+v,.36,.14,.36,0,0,0,6)
  }
  e.bar('#b8862c',.12,[-1.4,0,-hz+3],[-1.4,3.6,-hz+3],.1).bar('#b8862c',.09,[-1.4,3.5,-hz+3],[-4.4,4.5,-hz+3],.07).bar(tar,.015,[-4.3,4.4,-hz+3],[-4.3,1.4,-hz+3],.015,4)
  for(const [u,z,c] of [[1.3,hz-6,'#8a6a42'],[1.2,hz-7.3,'#4a6478'],[1.4,-hz+6,'#8a6a42'],[-1.4,2,'#a5462f']])e.block(c,u,.42,z,1,.75,1.1).block(snow,u,.84,z,1,.12,1.1,.05)
  b.add(e.geo(),null,x,sea+1.35,-d,0,a)
}
// A small fishing boat: a hull lofted from stern to bow, a wheelhouse, a mast, and the winter on its deck.
function boat(b,{x,d,a,seed,hz},_,sea){
  const e=new Parts(),paint=['#23507a','#8f2d25','#e4e2da','#2f5d49'][seed%4],cream='#e6e2d6',iron='#30363b',n=9,P=[],I=[],k=hz/4.6
  const rib=i=>{const t=i/n,w=1.5*(1-max(0,(t-.35)/.65)**2.4)*(.86+.14*Math.min(1,t*4)),top=.95+.95*max(0,t-.3)**1.6,z=4.6-9.2*t;return [[-w,top,z],[-w*.93,.2,z],[-w*.4,-.7,z],[0,-.85,z],[w*.4,-.7,z],[w*.93,.2,z],[w,top,z]]}
  for(let i=0;i<=n;i++)P.push(...rib(i).flat());for(let i=0;i<n;i++)for(let j=0;j<6;j++){const o=7*i+j;I.push(o,o+1,o+7,o+1,o+8,o+7)}
  for(let j=1;j<6;j++)I.push(0,j+1,j)
  const hull=new T.BufferGeometry();hull.setAttribute('position',new T.Float32BufferAttribute(P,3));hull.setIndex(I);e.add(hull,paint)
  for(let i=0;i<n;i++){const [p,q]=[rib(i),rib(i+1)];for(const j of [0,6])e.bar(cream,.07,p[j],q[j],.07,5)}
  e.block(snow,0,.72,1.2,2.5,.18,6,.06).block(snow,0,1,-2.3,1.7,.2,2.2,.08)
  e.block(cream,0,1.75,.9,1.7,2,2).block(iron,0,2.15,-.12,1.4,.62,.06).block(snow,0,2.87,.9,1.95,.26,2.3,.08);for(const s of [-1,1])e.block(iron,.86*s,2.15,.8,.05,.55,1.1)
  e.bar(iron,.05,[0,2.8,1.6],[0,6,1.6],.03,6).bar(iron,.035,[0,3.4,1.7],[0,4.4,4],.03,5).bar(iron,.012,[0,5.9,1.6],[0,1.9,-4.3],.012,3)
  const g=e.geo();g.scale(k,k,k);b.add(g,null,x,sea,-d,0,a)
}
// Open water: ruffled, dark where one looks down into it and the colour of the air where one looks along it, with new ice
// along the shore. `deep` is how far down the bed lies.
function water(root,{level,d0,d1,wide},ground){
  const X=[],D=[],P=[],A=[],I=[]
  for(let x=-wide;x<=wide;x+=Math.abs(x)<720?16:60)X.push(x)
  for(let d=d0;d<=d1;d+=d<d0+230?9:70)D.push(d)
  for(const d of D)for(const x of X){P.push(x,level,-d);A.push(level-ground(x,-d))}
  for(let j=0;j+1<D.length;j++)for(let i=0;i+1<X.length;i++){const k=j*X.length+i,l=k+X.length;I.push(k,k+1,l,k+1,l+1,l)}
  const g=new T.BufferGeometry(),time={value:0},m=new T.MeshPhongMaterial({color:'#08202f',shininess:130,specular:'#8a949c'})
  g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('deep',new T.Float32BufferAttribute(A,1));g.setAttribute('normal',new T.Float32BufferAttribute(P.map((_,i)=>i%3===1?1:0),3));g.setIndex(I)
  m.onBeforeCompile=s=>{
    s.uniforms.waveTime=time
    s.vertexShader='attribute float deep;varying float vDeep;varying vec2 vAt;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvDeep=deep;vAt=position.xz;')
    s.fragmentShader='uniform float waveTime;varying float vDeep;varying vec2 vAt;\n'+noise+`float swell(vec2 p){return iceNoise(vec3(p*vec2(.16,.3),waveTime*.35))+.45*iceNoise(vec3(p.yx*vec2(.9,.62)+7.,waveTime*.8));}
`+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float wide=iceNoise(vec3(vAt*.006,waveTime*.02)),floes=iceNoise(vec3(vAt*.55,3.))*.6+iceNoise(vec3(vAt*.13,9.))*.7;
      diffuseColor.rgb=mix(vec3(.05,.20,.24),diffuseColor.rgb,smoothstep(.5,7.,vDeep));
      float skin=smoothstep(.25,-.25,vDeep-1.5*floes);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.82,.87),skin);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      float off=length(vViewPosition),calm=(1.-.75*smoothstep(60.,900.,off))*(1.-skin)*(.6+.8*wide),h=swell(vAt);
      vec3 lap=normalize(vec3((h-swell(vAt+vec2(.35,0.)))*calm,1.,(h-swell(vAt+vec2(0.,.35)))*calm));
      normal=normalize((viewMatrix*vec4(lap,0.)).xyz);`)
      .replace('#include <specularmap_fragment>','#include <specularmap_fragment>\nspecularStrength*=1.-.8*skin;')
      .replace('#include <opaque_fragment>',`#ifdef USE_FOG
      {float glance=1.-clamp(dot(normalize(vViewPosition),normal),0.,1.);float air=dot(fogColor,vec3(.33));outgoingLight=mix(outgoingLight,mix(fogColor,vec3(.42,.86,1.5)*air,.7)*(.55+.3*wide),(.03+.72*pow(glance,5.))*(1.-.8*skin));}
      #endif
      #include <opaque_fragment>`)
  }
  const mesh=new T.Mesh(g,m);mesh.receiveShadow=false;g.computeBoundingSphere();root.add(mesh);mesh.userData.time=time
}
const noise='float iceHash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}\nfloat iceNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(iceHash(i),iceHash(i+vec3(1,0,0)),f.x),mix(iceHash(i+vec3(0,1,0)),iceHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(iceHash(i+vec3(0,0,1)),iceHash(i+vec3(1,0,1)),f.x),mix(iceHash(i+vec3(0,1,1)),iceHash(i+vec3(1,1,1)),f.x),f.y),f.z);}\n'
// Glacier ice: white where it is full of air, blue where it is dense, dusty where a summer lay. Its broken faces are flat.
function iceMaterial(){
  const m=new T.MeshPhongMaterial({color:'#dde6f0',shininess:60,specular:'#56707d'})
  m.onBeforeCompile=s=>{
    s.vertexShader='attribute vec2 ice;varying vec2 vIce;varying vec3 vAt;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvIce=ice;vAt=position;')
    s.fragmentShader='varying vec2 vIce;varying vec3 vAt;\n'+noise
      +s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      {
        float flute=iceNoise(vec3(vAt.x*1.7,vAt.y*.3,vAt.z*1.7)),band=iceNoise(vec3(vAt.x*.15,vAt.y*2.1+vAt.x*.21+vAt.z*.13,vAt.z*.15)),fine=iceNoise(vAt*6.);
        float deep=clamp(vIce.y*.75+.5*smoothstep(.45,.8,flute)-.25,0.,1.);
        vec3 c=mix(vec3(.55,.69,.77),vec3(.10,.36,.54),deep);
        c=mix(c,vec3(.70,.79,.85),smoothstep(.5,.78,.55*band+.45*fine)*(1.-.6*deep));
        c=mix(c,vec3(.44,.49,.51),.42*smoothstep(.74,.86,band));
        // Blown snow in the colour of the slope it lies on.
        diffuseColor.rgb*=mix(vec3(.84,.96,1.13)*(.88+.17*iceNoise(vAt*vec3(1.3,2.,1.3))+.1*fine),vec3(1.),vIce.x);
        diffuseColor.rgb=mix(diffuseColor.rgb,c,vIce.x);
      }`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      normal=normalize(mix(normal,normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),.45*vIce.x));
      // Close by the sun has dimpled it, in hollows a hand and an arm wide.
      float close=vIce.x*(1.-smoothstep(18.,60.,length(vViewPosition)));
      if(close>0.){
        vec3 big=vec3(iceNoise(vAt*1.1),iceNoise(vAt*1.1+31.),iceNoise(vAt*1.1+67.))-.5,small=vec3(iceNoise(vAt*4.3+9.),iceNoise(vAt*4.3+43.),iceNoise(vAt*4.3+83.))-.5;
        normal=normalize(normal+close*(viewMatrix*vec4(1.1*big+.6*small,0.)).xyz);
      }`)
      .replace('#include <specularmap_fragment>','#include <specularmap_fragment>\nspecularStrength*=vIce.x;')
  }
  return m
}
// Paint and timber that have stood in the weather: blotched, streaked down the walls, dirty by the ground. Snow stays clean.
function weathered(){
  const m=new T.MeshLambertMaterial({vertexColors:true})
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 vAt,vUp;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvAt=position;vUp=normal;')
    s.fragmentShader='varying vec3 vAt,vUp;\n'+noise+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      {
        float clean=smoothstep(.84,.9,min(diffuseColor.r,diffuseColor.g)),wall=1.-smoothstep(.3,.7,abs(normalize(vUp).y));
        float near=1.-smoothstep(25.,90.,length(vViewPosition)),blotch=iceNoise(vAt*vec3(.9,.7,.9)),run=iceNoise(vec3(vAt.x*3.7,vAt.y*.28,vAt.z*3.7)),grit=iceNoise(vAt*11.);
        vec3 worn=diffuseColor.rgb*(.8+.3*blotch)*(1.-.34*wall*smoothstep(.52,.82,run))*(1.-near*.2*(grit-.5));
        worn=mix(worn,vec3(.30,.29,.27),wall*near*.4*smoothstep(.68,.8,.6*blotch+.4*grit));
        diffuseColor.rgb=mix(worn,diffuseColor.rgb,clean);
      }`)
  }
  return m
}
export function marks(parent,blocks,ground,sea,course){
  const root=group(parent),forms={church,cross,lighthouse,jetty,boat},heaps=new Map(),mat=iceMaterial(),plain=weathered()
  const show=m=>{m.castShadow=m.receiveShadow=true;m.geometry.computeBoundingSphere();root.add(m)}
  for(const q of blocks)if(forms[q.form]){const b=new Parts();forms[q.form](b,q,ground,sea?.level);const m=b.mesh(root,plain);if(q.form==='church')m.userData.church=q;show(m)}
    else if(q.form==='arch'){
      const rock=arch(q,ground),drift={P:[],A:[],I:[]};show(new T.Mesh(rock,rockMaterial(course,snow)))
      footing(drift,q,rock,ground);heaps.set('arch'+q.d,drift)
    }
    else if(q.form){
      // By neighbourhoods, so only those in view are drawn.
      const k=q.form+round(q.d/90)+(q.x>0);if(!heaps.has(k))heaps.set(k,{P:[],A:[],I:[]});(q.form==='pipes'?pipes:serac)(heaps.get(k),q,ground)
    }
  for(const o of heaps.values()){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(o.P,3));g.setAttribute('ice',new T.Float32BufferAttribute(o.A,2));g.setIndex(o.I);g.computeVertexNormals()
    show(new T.Mesh(g,mat))
  }
  if(sea)water(root,sea,ground)
  return root.children
}
