import * as T from 'three'
import {poleColor,poleTop} from './signage.js'
import {propFinish,hash,Form,stake,mattress,tube,slab,cloth,wrap,mound,guy,sandbag} from './furniture-form.js'
// What stands along the piste as it looks from a few metres off, on High and
// Ultra only: poles, nets, mats, signs, the finish. Each takes the place of the plain one from the
// same plan (scenery.js), in the same mesh, so none costs a draw of its own.
const {min,max,sin,cos,hypot,PI}=Math
const netRed='#d8281d',yellow='#f4c417',snow='#edf3ff',hollow='#b9c9e2',cap='#1c2126'
const {pole:POLE,cap:SNOW}=propFinish

// Up off the slope at x,z, as [x,1,z]: snow lying on it takes the light as it does.
const rise=(ground,x,z)=>[(ground(x-.5,z)-ground(x+.5,z)),(ground(x,z-.5)-ground(x,z+.5))]
// The wind scours a small hollow round a pole and leaves a rim of snow about it.
function scour(f,x,z,ground,wind,seed){
  const [sx,sz]=rise(ground,x,z),n=10,row=(r,h,color,slope)=>Array.from({length:n},(_,j)=>{
    const a=-j/n*2*PI,cx=cos(a),cz=sin(a),lee=max(0,-(cx*wind[0]+cz*wind[1])),R=r*(1+.7*lee+.25*hash(seed,j)),X=x+cx*R,Z=z+cz*R
    return f.vertex([X,ground(X,Z)+h*(1+.8*lee),Z],[sx+cx*slope,1,sz+cz*slope],color,SNOW,[r>.2?1:0,0,seed,1])
  })
  f.sheet([row(.05,-.05,hollow,-.4),row(.11,.028,snow,-.3),row(.16,.030,snow,.12),row(.30,-.008,snow,.04)],true)
}
export function pistePole(f,c,{x,d,s},ground,wind){
  const y=c.heightAt(x,d),seed=hash(x,d),lean=[-.05*s+.11*(seed-.5),.11*(hash(d,x)-.5)],paint=poleColor(c)
  stake(f,x,y,-d,lean,[[-.35,1.13,.045,paint,POLE],[1.13,1.27,.049,snow,propFinish.reflector],
    ...s>0?[[1.27,1.48,.045,paint,POLE],[1.48,1.78,.066,poleTop(c),POLE]]:[[1.27,1.76,.045,paint,POLE]]],wind,seed)
  scour(f,x,-d,ground,wind,seed*99)
}
// The posts of a net lean each its own way, and the net hangs from where they are.
const leaning=p=>[.06*sin(p.x*3.1+p.z*1.7)+.09*(hash(p.x,p.z)-.5),.10*(hash(p.z,p.x)-.5)]
const nailed=(p,h)=>{const [a,b]=leaning(p);return [p.x-a*h,p.y+h,p.z+b*h]}
function netPosts(f,run,wind){
  run.forEach((p,i)=>{
    const [a,b]=leaning(p),seed=hash(p.x,p.z)
    stake(f,p.x,p.y,p.z,[-a,b],[[-.3,1.93,.035,netRed,POLE],[1.93,2.0,.05,cap,propFinish.paint]],wind,seed,6)
    if(i&&i+1<run.length)return
    // A crash pad where a faller would meet the first and last post.
    const o=run[i?i-1:1],l=hypot(o.x-p.x,o.z-p.z)||1,ex=(o.x-p.x)/l*.31,ez=(o.z-p.z)/l*.31
    mattress(f,[p.x-ex,p.y,p.z-ez],[p.x+ex,p.y,p.z+ez],.05,1.35,.34,yellow,seed,2)
  })
}
// Snow drifted and pushed up along the foot of a fence, deepest at its posts.
function drifted(f,run,w,ground){
  const rows=[]
  for(let i=0;i+1<run.length;i++){
    const p=run[i],q=run[i+1],l=hypot(q.x-p.x,q.z-p.z)||1,nx=-(q.z-p.z)/l,nz=(q.x-p.x)/l
    for(let k=0;k<(i+2<run.length?3:4);k++){
      const t=k/3,x=p.x+(q.x-p.x)*t,y=p.y+(q.y-p.y)*t,z=p.z+(q.z-p.z)*t,r=hash(x,z),h=.10+.13*r+(k%3?0:.07),W=w*(.8+.6*hash(z,x)),[sx,sz]=rise(ground,x,z)
      rows.push([[-1.3,-1],[-.55,.62],[.05,1],[.6,.55],[1.3,-1]].map(([o,v])=>{
        const X=x+nx*W*o,Z=z+nz*W*o
        return f.vertex([X,v<0?ground(X,Z)-.008:y+h*v,Z],[sx+nx*o*.16,1,sz+nz*o*.16],snow,SNOW,[v<0?1:0,0,r,1])
      }))
    }
  }
  if(rows.length>1)f.sheet(rows)
}
// All of one 90 m stretch of the plan, in one geometry.
// `extras`: what stands in it besides, each (form, ground, wind)=>.
export function pisteForm(plan,c,ground,extras=[]){
  const f=new Form(),wind=[-(c.wind?.dx??0),-(c.wind?.dz??0)]
  for(const p of plan.poles)pistePole(f,p.on??c,p,ground,wind)
  if(plan.net){netPosts(f,plan.net,wind);drifted(f,plan.net,.26,ground)}
  for(const bend of plan.bends){
    const run=bend.map(p=>({x:p.x,y:p.y,z:-p.d})),s=Math.sign(run[0].x-c.center(-run[0].z))
    netPosts(f,run,wind)
    for(let i=0;i+1<run.length;i++){
      const p=run[i],q=run[i+1],l=hypot(q.x-p.x,q.z-p.z),k=.05/l,o=s*.22,at=t=>[p.x+(q.x-p.x)*t-o,p.y+(q.y-p.y)*t,p.z+(q.z-p.z)*t]
      mattress(f,at(k),at(1-k),-.10,.85,.24,yellow,hash(p.x,q.z))
    }
    drifted(f,run,.34,ground)
  }
  for(const draw of extras)draw(f,ground,wind)
  return f.F.length?f.geo():null
}
// Every net of the run in one mesh. `uv` is metres along it and up it, off the
// lower rope, so the mesh stays as wide where the net hangs slack.
export const netHeight=1.76
export function netForm(plans,c,ground){
  const pos=[],uv=[],idx=[],ranges=[],along=6,rise=4
  let u=0
  for(const plan of plans){
    const from=idx.length,runs=[...plan.net?[plan.net]:[],...plan.bends.map(b=>b.map(p=>({x:p.x,y:p.y,z:-p.d})))]
    for(const run of runs)for(let i=0;i+1<run.length;i++){
      const p=run[i],q=run[i+1],l=hypot(q.x-p.x,q.z-p.z)||1,nx=-(q.z-p.z)/l,nz=(q.x-p.x)/l,seed=hash(p.x,q.z),at=pos.length/3
      const slack=.07+.10*seed,belly=(.08+.12*hash(q.x,p.z))*(seed>.5?1:-1)
      for(let k=0;k<=along;k++){
        const t=k/along,hang=sin(PI*t),a0=nailed(p,.08),a1=nailed(q,.08),b0=nailed(p,1.86),b1=nailed(q,1.86),mid=(m,n,j)=>m[j]+(n[j]-m[j])*t
        for(let j=0;j<=rise;j++){
          const v=j/rise,o=belly*hang*sin(PI*min(1,v*1.1)),X=mid(a0,a1,0)*(1-v)+mid(b0,b1,0)*v+nx*o,Z=mid(a0,a1,2)*(1-v)+mid(b0,b1,2)*v+nz*o
          const foot=max(mid(a0,a1,1),ground(X,Z)+.05)
          pos.push(X,foot*(1-v)+(mid(b0,b1,1)-slack*hang)*v,Z);uv.push(u+l*t,v*netHeight)
        }
      }
      for(let k=0;k<along;k++)for(let j=0;j<rise;j++){const a=at+k*(rise+1)+j,b=a+rise+1;idx.push(a,b,b+1,a,b+1,a+1)}
      u+=l
    }
    ranges.push([from,idx.length])
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx);g.computeVertexNormals()
  return {g,ranges}
}
// The cords are worked out per pixel as the share of it they cover, so from
// afar they melt into one even veil and nothing flickers.
export function netMaterial(plain){
  const mat=new T.MeshLambertMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,alphaTest:plain.alphaTest})
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 vNet;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvNet=uv;')
    s.fragmentShader=`varying vec2 vNet;
      float h2(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*17.);}
      float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y);}
      vec2 filled(vec2 x,float gap,float cord){return floor(x/gap)*cord+min(mod(x,gap),vec2(cord));}
    `+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      {
        float high=vNet.y,far=smoothstep(14.,55.,vViewPosition.z);
        vec2 p=vNet+.010*vec2(sin(vNet.y*23.+vNet.x*3.),sin(vNet.x*19.+vNet.y*5.)),wide=max(fwidth(p),vec2(.0008));
        const float gap=.098,cord=.0125;
        vec2 on=(filled(p+.5*wide,gap,cord)-filled(p-.5*wide,gap,cord))/wide;
        float cover=clamp(1.-(1.-on.x)*(1.-on.y),0.,1.);
        vec2 cross=abs(mod(p-.5*cord+.5*gap,gap)-.5*gap);
        float knot=(1.-smoothstep(.009,.013,length(cross)))*(1.-smoothstep(.004,.02,max(wide.x,wide.y)));
        cover=max(cover,knot);
        // Plied cord close by, a brighter veil from afar.
        float ply=.5+.5*sin((p.x+p.y)*620.);ply=mix(ply,.5,smoothstep(.001,.004,max(wide.x,wide.y)));
        vec3 red=vec3(.62,.028,.020)*(.62+.6*ply+.3*knot);
        float alpha=mix(cover,max(cover,.40),far);
        // A rope along the top and one along the foot.
        float edge=min(high,${netHeight.toFixed(2)}-high),thin=max(wide.y,.001),rope=(1.-smoothstep(.017,.017+thin,edge))*min(1.,.034/thin+.35);
        vec3 twist=vec3(.80,.78,.72)*(.55+.45*sin(vNet.x*150.+edge*160.)*(1.-smoothstep(.004,.02,wide.x))+.1);
        red=mix(red,mix(twist,vec3(.70,.07,.05),.55),rope);alpha=max(alpha,rope);
        // Snow the wind has stuck in the lower squares.
        float drift=.10+.42*n2(vec2(vNet.x*.7,3.))*n2(vec2(vNet.x*2.9,7.)),stuck=smoothstep(drift+.05,drift-.08,high+.10*(n2(vNet*11.)-.5));
        stuck*=mix(smoothstep(.36,.50,.6*n2(p*7.)+.4*n2(p*19.)+.4*(1.-high/drift)-.1),.7,smoothstep(.02,.08,wide.x));
        red=mix(red,vec3(.80,.86,.95),stuck);alpha=max(alpha,stuck*.94);
        diffuseColor=vec4(red,alpha);
      }`)
  }
  mat.customProgramCacheKey=()=>'hung-net'
  return mat
}
// ---- Signs and the finish. Each stands where the plain one in scenery.js does and is as big.
const steel='#8d9aa5',iron='#3a4a5a',navy='#0d2c4f',ply='#b08a5a',orange='#e2551f'
const nut=(f,x,y,z,nx,nz,r=.016)=>tube(f,[x,y,z],[x+nx*.014,y,z+nz*.014],r,steel,propFinish.steel,6)
// The run's board: ply between two round posts, bolted to battens, snow along the top. Its print is a plane of its own.
export function boardForm(f,{x,y,d,ry},legs,ground,wind){
  const c=cos(ry),s=sin(ry),at=(u,h,w)=>[x+u*c+w*s,y+h,-d-u*s+w*c],seed=hash(x,d)
  for(const l of legs){
    // Behind the board: the plain posts stand before it, across the last letters.
    const [px,,pz]=at((l.x-x)*c+(l.d-d)*s,0,-.14),g=ground(px,pz)
    stake(f,px,g,pz,[0,0],[[-.2,y+2.35-g,.05,iron,propFinish.steel]],wind,seed,9)
    scour(f,px,pz,ground,wind,seed*31)
  }
  slab(f,...at(0,1.78,-.035),1.92,1.08,.03,ply,propFinish.wood,ry)
  slab(f,...at(0,1.78,-.012),1.90,1.06,.012,navy,propFinish.paint,ry)
  for(const v of [1.45,2.1])slab(f,...at(0,v,-.075),1.78,.07,.05,'#8a6a45',propFinish.wood,ry)
  for(const u of [-.82,.82])for(const v of [1.45,2.1]){
    nut(f,...at(u,v,-.006),s,c,.02)
    // The clamp round the post behind.
    slab(f,...at(u,v,-.10),.15,.05,.05,steel,propFinish.steel,ry)
  }
  mound(f,at(-.95,2.315,-.035),at(.95,2.315,-.035),.07,.13,seed,7)
}
// Tape between posts, slack in the middle: [x,z] pairs.
export function tapeForm(f,[x0,z0],[x1,z1],color,ground,wind){
  const a=ground(x0,z0),b=ground(x1,z1),seed=hash(x0,z1),l=hypot(x1-x0,z1-z0)
  for(const [x,y,z] of [[x0,a,z0],[x1,b,z1]])stake(f,x,y,z,[.03*(hash(x,z)-.5),0],[[-.2,1.08,.026,color,POLE],[1.08,1.12,.032,cap,propFinish.paint]],wind,seed)
  cloth(f,8,3,(u,v)=>[x0+(x1-x0)*u,a+(b-a)*u+.48+.5*v-.05*sin(PI*u)*(1+.5*v),z0+(z1-z0)*u+.03*sin(u*9+seed*7)*(1-v)],[l,.5],seed,color,u=>.6*sin(PI*u))
}
// How the finish's cloth lies in folds, `u` metres along it and `v` up it; the word on it (finishWord) lies the same.
const drape=(u,v,h)=>.055*sin(u*1.9+.7*sin(u*.6))*(1-.75*v/h)+.035*sin(u*4.7+v*1.3+sin(u*1.1))*(1-.85*v/h)
// Drawn up a little between its lashings, every 0.8 m.
const hem=(u,v,h)=>.07*sin(PI*(u-.05)/.8)**2*max(0,1-3*v/h)
const swing=(u,v,w,h)=>.75*sin(PI*min(1,max(0,v/h)))*min(1,4*u/w,4*(1-u/w))
const clothOver=5.18,clothTall=1.52
export function finishForm(f,c,ground,wind){
  const d=c.length,x=c.center(d),y=c.heightAt(x,d),z=-d,W=c.half(d)+1.2,span=2*W+.85,x0=x-span/2
  for(const s of [-1,1]){
    // A square mast of tubes, crossed on every side, in a lashed mattress as high as a skier can hit it.
    const X=x+s*W,r=.17,foot=min(ground(X,z),y)-.35,top=y+7.05,n=8,seed=hash(s,d)
    for(const a of [-1,1])for(const b of [-1,1])tube(f,[X+a*r,foot,z+b*r],[X+a*r,top,z+b*r],.028,steel,propFinish.steel)
    for(let i=0;i<n;i++){
      const a=y+3.1+(top-y-3.1)*i/n,b=y+3.1+(top-y-3.1)*(i+1)/n,t=i%2?1:-1
      for(const e of [-1,1]){tube(f,[X-t*r,a,z+e*r],[X+t*r,b,z+e*r],.014,steel,propFinish.steel,4);tube(f,[X+e*r,a,z-t*r],[X+e*r,b,z+t*r],.014,steel,propFinish.steel,4)}
    }
    wrap(f,X,ground(X,z)-.25,z,.40,3.35,orange,seed)
    mound(f,[X-.2,top,z],[X+.2,top,z],.22,.2,seed+2,3)
    guy(f,[X+s*.17,y+5,z],[X+s*4,ground(X+s*4,z+6),z+6],seed);guy(f,[X+s*.17,y+5,z],[X+s*3.2,ground(X+s*3.2,z-4),z-4],seed+3)
  }
  // Two pipes across; the cloth is laced between them, a blown-up tube in sections along the top.
  for(const v of [clothOver-.05,clothOver+clothTall+.05])tube(f,[x-span/2,y+v,z],[x+span/2,y+v,z],.04,steel,propFinish.steel,8)
  const nu=Math.round(span*4),face=(u,v,o)=>[x0+u,y+clothOver+v+hem(u,v,clothTall),z+.265+o+drape(u,v,clothTall)]
  cloth(f,nu,5,(u,v)=>face(u*span,v*clothTall,0),[span,clothTall],.3,navy,(u,v)=>swing(u*span,v*clothTall,span,clothTall))
  for(let i=0;i<=span/.8;i++){const u=min(span-.05,.05+i*.8);for(const [v,e] of [[clothTall,.05],[0,-.05]])tube(f,face(u,v,.0),[x0+u,y+clothOver+v+e,z],.007,'#e8ecef',propFinish.fabric,3)}
  const bays=Math.round(span/1.15)
  for(let i=0;i<bays;i++){
    const a=x0+span*i/bays,b=x0+span*(i+1)/bays
    f.sheet([0,.08,.5,.92,1].map((t,k)=>Array.from({length:8},(_,j)=>{
      const q=-j/8*2*PI,r=k===0||k===4?.105:k===2?.155:.145
      return f.vertex([a+(b-a)*t,y+6.86+r*sin(q),z+.05+r*cos(q)],[k===0?-.6:k===4?.6:0,sin(q),cos(q)],'#d9fe33',propFinish.fabric,[t,j/8,i,1])
    })),true)
    mound(f,[a+.1,y+6.99,z+.05],[b-.1,y+6.99,z+.05],.10,.09,i,2)
  }
  // The chequers are sewn on, so they hang and swing with it.
  for(let i=0;i<8;i++)for(const s of [-1,1])for(let j=0;j<3;j++){
    const u=x+(W-i*.51-.8)*s-x0-.255,v=5.27-clothOver+.44*j
    cloth(f,3,2,(p,q)=>face(u+p*.51,v+q*.44,.03),[.51,.44],i,(i+j)%2?snow:navy,(p,q)=>swing(u+p*.51,v+q*.44,span,clothTall))
  }
}
// The word, `w` by `h` with its middle at (cx,cy,cz), as a sheet that lies in the folds of the cloth behind it.
export function finishWord(c,plain,w,h){
  const {x:cx,y:cy,z:cz}=plain,d=c.length,x=c.center(d),y=c.heightAt(x,d),span=2*(c.half(d)+1.2)+.85,g=new T.PlaneGeometry(w,h,48,4),p=g.attributes.position,at=new Float32Array(p.count*4),normal=g.attributes.normal
  for(let i=0;i<p.count;i++){
    const u=p.getX(i)+cx-x+span/2,v=p.getY(i)+cy-y-clothOver
    p.setZ(i,-d+.265+.045+drape(u,v,clothTall)-cz);normal.setXYZ(i,0,0,1);at.set([u,v,.3,swing(u,v,span,clothTall)],i*4)
  }
  g.setAttribute('propAt',new T.BufferAttribute(at,4))
  return g
}
// Half a slalom gate, on its own ground: a pole on a hinge screwed into the snow, a lighter one outside it, cloth between.
export function gateForm(red,mark=snow){
  const f=new Form(),col=red?'#f43316':'#0066e3',calm=[0,0]
  stake(f,0,0,0,[0,0],[[-.35,.06,.038,cap,propFinish.paint],[.06,.12,.05,'#4a545d',propFinish.steel],[.12,.2,.042,cap,propFinish.paint],[.2,1.02,.033,col,POLE],[1.02,1.12,.0335,mark,propFinish.reflector],[1.12,2.24,.033,col,POLE],[2.24,2.28,.04,cap,propFinish.paint]],calm,.31,9)
  stake(f,.94,0,0,[0,0],[[-.35,.1,.03,cap,propFinish.paint],[.1,2.24,.024,col,POLE],[2.24,2.27,.03,cap,propFinish.paint]],calm,.77,7)
  const w=.88,h=.78,at=(u,v,o)=>[.03+u,1.142+v,o+.022*sin(u*7+v*2)*sin(PI*u/w)],free=(u,v)=>.9*sin(PI*u/w)*(1-.5*v/h)
  const patch=(nu,nv,q,wide,tall,colour,o)=>cloth(f,nu,nv,(u,v)=>{const [a,b]=q(u,v);return at(a,b,o)},[wide,tall],.4,colour,(u,v)=>free(...q(u,v)))
  patch(9,5,(u,v)=>[u*w,v*h],w,h,col,0)
  patch(9,1,(u,v)=>[.02+u*(w-.04),.055+v*.065],w,.065,mark,.012)
  for(const [a,b] of [[[.2,.285],[.46,.589]],[[.45,.589],[.714,.285]]])patch(3,1,(u,v)=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u+(v-.5)*.09],.4,.09,mark,.012)
  // Laced to both poles.
  for(const v of [.04,.27,.5,.74])for(const [a,b] of [[0,.04],[.9,.94]])tube(f,[a,1.142+v,.03],[b,1.142+v,.03],.008,cap,propFinish.paint,4)
  return f.geo()
}
