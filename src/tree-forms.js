import {spruceGrowth} from './spruce-growth.js'
import * as T from 'three'
import {TAU} from './mesh.js'
import {random,clamp,mix,smooth} from './trails.js'
// The conifers of High and Ultra: the bough pictures (art/needles.py), the
// crowns that carry them, and the far tree cards, which are drawn from those
// same crowns so that a tree is one tree near and far.
const {abs,min,max,sin,cos,round,floor,hypot,sqrt,PI}=Math
const bytes=Uint8Array.from({length:4097},(_,i)=>{const v=i/4096;return round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055))})
const toByte=v=>bytes[v<=0?0:v>=1?4096:(v*4096+.5)|0]
const linear=Float32Array.from({length:256},(_,i)=>{const c=i/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4})
const grain=Float32Array.from({length:4096},(_,i)=>{const v=sin(i*127.1+11.7)*43758.5453;return v-floor(v)}),cell=(x,y)=>grain[(x*71+y*1013)&4095]
function noise(x,y){
  const i=floor(x),j=floor(y),u=(x-i)**2*(3-2*(x-i)),v=(y-j)**2*(3-2*(y-j))
  return mix(mix(cell(i,j),cell(i+1,j),u),mix(cell(i,j+1),cell(i+1,j+1),u),v)
}
// A picture with its smaller copies. Averaging thins needles away with
// distance, so each copy's alpha is raised until as much of it passes the cut
// as in the full picture; clear texels take the colour around them.
export function picture(data,w,h,cut){
  const levels=[{data,width:w,height:h}],covered=(d,k)=>{let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]*k>cut*255;return n*4/d.length},goal=covered(data,1)
  while(w>1||h>1){
    const s=levels.at(-1),W=max(1,w>>1),H=max(1,h>>1),d=new Uint8Array(W*H*4)
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      let r=0,g=0,b=0,a=0
      for(let k=0;k<4;k++){const i=4*(min(h-1,2*y+(k>>1))*w+min(w-1,2*x+(k&1))),q=s.data[i+3];r+=linear[s.data[i]]*q;g+=linear[s.data[i+1]]*q;b+=linear[s.data[i+2]]*q;a+=q}
      if(a)d.set([toByte(r/a),toByte(g/a),toByte(b/a),a/4],4*(y*W+x))
    }
    // A mip can gain as well as lose covered pixels when several
    // narrow frosted sprays meet. Permit attenuation as well as lift.
    let lo=0,hi=8
    for(let k=0;k<10;k++){const m=(lo+hi)/2;if(covered(d,m)<goal)lo=m;else hi=m}
    const alpha=Math.abs(covered(d,lo)-goal)<Math.abs(covered(d,hi)-goal)?lo:hi
    if(W>4)for(let i=3;i<d.length;i+=4)d[i]=min(255,d[i]*alpha)
    levels.push({data:d,width:W,height:H});w=W;h=H
  }
  for(let l=levels.length-2;l>=0;l--){
    const s=levels[l],n=levels[l+1]
    for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){
      const i=4*(y*s.width+x)
      if(!s.data[i+3]){const j=4*(min(n.height-1,y>>1)*n.width+min(n.width-1,x>>1));s.data[i]=n.data[j];s.data[i+1]=n.data[j+1];s.data[i+2]=n.data[j+2]}
    }
  }
  const t=new T.DataTexture(data,levels[0].width,levels[0].height)
  t.mipmaps=levels;t.generateMipmaps=false
  t.colorSpace=T.SRGBColorSpace;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.anisotropy=4
  t.userData.shared=true;t.needsUpdate=true
  return t
}
// One bough, 384 by 256. From above (`side` false) it is a fan of sprays;
// from the side the sprays hang from the limb. `load` is the snow, 0 to 3.
const TW=384,TH=256
function bough(out,W,ox,oy,load,side){
  const r=random(77+load*31+(side?7:0)),col=new Float32Array(TW*TH*4),snow=new Float32Array(TW*TH)
  const dot=(x,y,c,a)=>{
    const i=floor(x),j=floor(y),u=x-i,v=y-j
    for(let k=0;k<4;k++){
      const X=i+(k&1),Y=j+(k>>1),q=a*(k&1?u:1-u)*(k>>1?v:1-v)
      if(X<1||Y<1||X>=TW-1||Y>=TH-1||q<.02)continue
      const o=4*(Y*TW+X),A=col[o+3]
      for(let n=0;n<3;n++)col[o+n]=mix(col[o+n],c[n],A?q:1)
      col[o+3]=min(1,A+q)
    }
  }
  const drift=(x0,y0,x1,y1,R)=>{
    const dx=x1-x0,dy=y1-y0,L=dx*dx+dy*dy||1
    for(let y=max(1,floor(min(y0,y1)-R));y<=min(TH-2,max(y0,y1)+R);y++)for(let x=max(1,floor(min(x0,x1)-R));x<=min(TW-2,max(x0,x1)+R);x++){
      const t=clamp(((x-x0)*dx+(y-y0)*dy)/L),d=hypot(x-x0-t*dx,y-y0-t*dy)
      if(d<R)snow[y*TW+x]=max(snow[y*TW+x],sqrt(1-(d/R)**2)*min(1,R/7))
    }
  }
  const weight=[4,6.8,10,14][load]
  // A twig with its needles on both sides, thinning to a point.
  const twig=(x,y,a,L,order,fall)=>{
    const bend=(r()-.5)*.5+fall,steps=max(3,round(L/2.1)),pts=[[x,y]]
    for(let i=0;i<steps;i++){
      const t=i/steps,A=a+bend*t
      x+=cos(A)*L/steps;y+=sin(A)*L/steps;pts.push([x,y])
      if(order<2)dot(x,y,[.078,.045,.024],.98)
      for(const s of [-1,1]){
        const N=(order?10.2:8.4)*(.45+r())*(1-.35*t),B=A+s*(.3+.95*r()),lit=.39+1.26*r()+.33*t
        const c=[.019*lit,.042*lit,.025*lit],axisX=cos(B),axisY=sin(B)
        // Individual tapered, bent needles with a lit edge only at their
        // roots. Thin tips leave actual alpha gaps, not blended green paint.
        for(let q=0;q<N;q+=.8){
          const u=q/N,curve=.19*u*u*s*q,X=x+axisX*q-axisY*curve,Y=y+axisY*q+axisX*curve
          dot(X,Y,c,.94-.40*u)
          if(u<.48&&lit>1.07)dot(X-axisY*.53,Y+axisX*.53,[.039*lit,.073*lit,.043*lit],.36*(1-u))
        }
      }
    }
    // Snow lies along it but never over the last of the tip.
    const keep=floor(pts.length*(.80-.05*load*order*.5))
    for(let i=3;i<keep;i+=3){
      const [px,py]=pts[i-3],[qx,qy]=pts[i],hang=side&&order?max(0,1-i/pts.length*2.1):1
      const R=weight*(order===0?1:order===1?.78:.5)*(.55+.9*noise(qx*.06+load*9,qy*.06))*(1-.45*i/pts.length)*hang
      if(R>1.3)drift(px,py+(side?R*.75:0),qx,qy+(side?R*.75:0),R)
    }
    return pts
  }
  const y0=side?TH*.69:TH*.5,spine=twig(6,y0,0,TW*.93,0,(r()-.5)*.05)
  for(let i=5,s=1;i<spine.length-4;i+=(side?3.4:4.1)*(.45+1.1*r()),s=-s){
    const [x,y]=spine[floor(i)],u=i/spine.length
    const L=side?TH*.56*min(1,.45+u*1.9)*(1-u)**.42*(.45+.75*r()):TH*.60*min(1,.36+u*2.3)*(1-u)**.52*(.62+.55*r())
    const a=side?(s<0&&r()<.35?.7:-(.95+.42*r())):s*(.66+.44*r()),len=side&&a>0?L*.32:L
    const pts=twig(x,y,a,len,1,side?-.18:-s*.22)
    // Its own side shoots.
    for(let k=5,q=1;k<pts.length-3;k+=6+3*r(),q=-q)twig(...pts[floor(k)],a+q*(.6+.3*r()),len*.30*(1-k/pts.length)+7,2,0)
  }
  // Only crumbs and frost belong in the branch picture. Do not blur a
  // white blanket across the sprays: the solid caps carry the actual load.
  const flat=new Float32Array(snow.length)
  for(let y=1;y<TH-1;y++)for(let x=1;x<TW-1;x++){
    const i=y*TW+x
    flat[i]=.5*snow[i]+.125*(snow[i-1]+snow[i+1]+snow[i-TW]+snow[i+TW])
  }
  for(let y=2;y<TH-2;y++)for(let x=2;x<TW-2;x++){
    const i=y*TW+x,o=4*i,e=4*((y+oy)*W+x+ox)
    const clump=noise(x*.145+y*.041+load*7,y*.22)
    const crumbs=.58*clump+.42*noise(x*.48,y*.66+9)
    const dust=smooth(.24,.73,flat[i])*smooth(.34,.73,crumbs)
    const lie=clamp(dust*(.23+.57*col[o+3])+(load>=2?.18:.075)*smooth(.76,.92,clump)*flat[i])
    const nx=flat[i+1]-flat[i-1],ny=flat[i+TW]-flat[i-TW]
    const bright=clamp(.61+.51*ny-.30*nx+.24*crumbs,.42,.91)
    const a=max(col[o+3],lie*.80),k=a?lie/a:0,white=[bright*.92,bright*.965,min(1,bright*.99+.03)]
    for(let n=0;n<3;n++)out[e+n]=toByte(mix(col[o+n],white[n],min(1,k)))
    out[e+3]=round(255*min(1,a))
  }
}
let boughs=null,cards=null
// The boughs photographed in Blender (art/needles.py), row 0 at the foot of a picture; drawn in code only where no picture can be read.
export function boughArt(photo){
  if(boughs)return boughs
  if(photo&&typeof document!=='undefined'){
    const canvas=document.createElement('canvas'),{width,height}=photo;canvas.width=width;canvas.height=height
    const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(photo,0,0)
    return boughs=picture(new Uint8Array(g.getImageData(0,0,width,height).data.buffer),width,height,.32)
  }
  const W=4*TW,data=new Uint8Array(W*2*TH*4)
  for(let load=0;load<4;load++)for(const side of [false,true])bough(data,W,load*TW,side?TH:0,load,side)
  return boughs=picture(data,W,2*TH,.32)
}
// Four habits: skirted, slim, broad and laden, open at the tree line. A bough
// is an arched sheet with drooping edges and a curtain of sprays below it.
// The same leader profiles are used by the full trunk and the far cards.
export const leaderHeight=[.987,.980,.990,.866]
// Reserve the original per-habit index budgets even if cap placement
// changes later. Many new shapes use fewer triangles than their old mesh.
export const crownBudget=[1664,1474,1830,1300]
export function crownForm(type){
  const rng=random(6121+type*877),pos=[],uv=[],col=[],idx=[],twig=[],treeSurface=[],caps=[]
  const width=[1.04,.86,1.08,.95][type],base=[.105,.135,.090,.165][type],reach=[.86,.91,.74,1.05][type]
  const broken=type===3,limit=broken?.855:.953
  const snow=[1.46,.62,2.3,1.05][type],lean=(rng()-.5)*.035
  const patch=(nu,nv,point,tile,top,shade,phase)=>{
    const i0=pos.length/3
    for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){
      const u=i/nu,v=j/nv,p=point(u,v)
      pos.push(p[0],clamp(p[1],.03,1.04),p[2]);twig.push(phase);treeSurface.push(0)
      uv.push(.25*tile+.002+.246*u,(top?0:.5)+.005+.49*v)
      const k=shade*(.48+.52*u**.7)*(top?1:.62+.38*v)
      col.push(k*.965,k*.985,k)
    }
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=i0+i*(nv+1)+j,b=a+nv+1;idx.push(a,b,b+1,a,b+1,a+1)}
  }
  const limb=(h,az,l,tilt,tile,shade,small)=>{
    const c=cos(az),s=sin(az),x=lean*h*h,z=(.011*sin(type+h*5.7)+lean*.46)*h*h,phase=h*24+az*.72
    const span=.68+.2*rng(),droop=.13+.05*tile+.09*rng(),sag=(.30+.10*tile+.16*rng())*(1.16-h),deep=.56+.2*rng(),roll=(rng()-.5)*.34,sweep=(rng()-.5)*.24
    // Down under the load, then the tip turns up.
    const rise=max(tilt,.8*sag+(.066-h)/l) // low loaded tips cannot fold their snow shells below the root
    const y=u=>h+l*(rise*u-sag*u*u*(1.55-.75*u))
    patch(2,small?1:2,(u,v)=>{
      const w=(v-.5)*span*l,q=l*u,o=w+sweep*q*u
      return [x+c*q+s*o,y(u)+l*.02-droop*l*(2*v-1)**2*(.35+.65*u)+roll*w,z+s*q-c*o]
    },tile,true,shade,phase)
    patch(small?1:2,1,(u,v)=>{const o=sweep*l*u*u;return [x+c*l*u+s*o,y(u)+(v-.69)*deep*l,z+s*l*u-c*o]},tile,false,shade*.94,phase)
    const key=cell(floor(h*113.71),floor(az*91.31+type*31))
    if(l>.073&&tile>0&&h<.88&&key>.15){
      const thickness=l*(.063+.019*tile+.025*key)
      const start=.13+.14*key,end=.67+.20*key
      const sides=8,cost=6*sides
      caps.push({key,cost,draw(){
        // One soft drape over the loaded limb. Rounded rings, longer side
        // shoulders and a small lower return bury it in the needles instead
        // of perching a diamond on the branch. No additional material batch.
        const k=pos.length/3
        const v=(u,across,up,lift,arch)=>{
          const q=l*u,o=sweep*q*u+across+(key-.5)*l*.11*u
          pos.push(x+c*q+s*o,clamp(y(u)+l*.010+up+roll*across,.03,1.04),z+s*q-c*o)
          // The cap bypasses the picture; its existing UVs carry the roof's
          // smooth across/along light instead. Keep the snow tile invariant.
          uv.push(.25*tile+.019+.212*lift,.038+.42*arch)
          const k=(.85+.12*shade)*mix(.66,1.,smooth(.1,.91,lift))
          col.push(k*.95,k*.974,k)
          twig.push(phase);treeSurface.push(1)
        }
        v(start,0,-thickness*.11,.48,0)
        for(const [u,width,rise] of [[.20,.57,.64],[.50,1.,1.],[.79,.69,.74]]){
          const wide=l*span*(.155+.033*tile)*width
          for(let j=0;j<sides;j++){
            const a=TAU*j/sides,b=sin(a),side=cos(a)
            const across=wide*(side*(1+.13*b)+(key-.5)*.32)
            const up=thickness*(b>=0?b*rise:b*.39)-.070*wide*side*side
            v(mix(start,end,u),across,up,.5+.5*b,u)
          }
        }
        v(end,0,-thickness*.25,.42,1)
        for(let j=0;j<sides;j++){
          const n=(j+1)%sides,a=k+1+j,b=k+1+n,f=a+sides,g=b+sides,q=f+sides,r=g+sides
          idx.push(k,b,a,a,b,g,a,g,f,f,g,r,f,r,q,q,r,k+1+3*sides)
        }
      }})
    }
  }
  let h=base,phase=rng()*TAU
  // Thin dead-looking boughs in the shade under the crown.
  for(let j=0;j<3;j++)limb(base*(.62+.12*j),phase+2.2*j+rng(),.062+.035*rng(),-.22,max(0,round(snow)-1),.62,true)
  phase=spruceGrowth(type,base,limit,width,reach,snow,rng,limb)
  // One habit has a snapped leader and two asymmetric side shoots.
  // The others keep their different full spires.
  const tips=broken?3:6
  for(let j=0;j<tips;j++)limb((broken?.824:.95)+.029*j/tips,
    phase+2.4*j, (broken?.057:.034)-.003*j,broken?.22:.5,max(0,round(snow)-1),.95,true)
  caps.sort((a,b)=>b.key-a.key)
  // Preserve the v61 maximum actually used, not just the older art ceiling.
  // Redistribute the available faces from flat facets to a rounder section.
  const budget=[1650,1440,1818,1290][type]
  for(const cap of caps){
    if(idx.length/3+cap.cost>budget)break
    cap.draw()
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  for(const [name,data,size] of [['position',pos,3],['uv',uv,2],['color',col,3],['twig',twig,1],['treeSurface',treeSurface,1]])g.setAttribute(name,new T.Float32BufferAttribute(data,size))
  g.computeBoundingSphere()
  return g
}
// The six needled trees of the old card atlas, in its order without the two
// bare ones: which crown stands in for each (Forest uses the same table).
export const habit=[0,3,1,0,2,1,2,3]
const CW=384,CH=768
// A few pixels wide, single boughs fall between the pixels and leave a stick. From far off a fir is
// one dark cone to its tip, so the small pictures fill each crown out to the line of its bough ends.
function distantFirs(art){
  const fine=art.mipmaps[2],cw=fine.width/3,ch=fine.height/2
  for(let k=0;k<6;k++){
    const ox=k%3,oy=k/3|0,reach=[]
    for(let y=0;y<ch;y++){
      let far=0
      for(let x=0;x<cw;x++)if(fine.data[4*((oy*ch+y)*fine.width+ox*cw+x)+3]>79)far=max(far,abs(x+.5-cw/2)/cw)
      reach.push(far)
    }
    const top=1+reach.findLastIndex(q=>q>0),wide=max(...reach),low=reach.findIndex(q=>q>wide*.5)
    for(let l=4;l<7;l++){
      const m=art.mipmaps[l],w=m.width/3,h=m.height/2
      for(let y=0;y<h;y++){
        const f=((y+.5)/h*ch-low)/(top-low);if(f<0||f>1)continue
        // Whorls still show at the nearer size; the lowest boughs lift off the snow.
        const half=wide*(1-f)*w*(l>4?.92:.42+.42*(y&1))*min(1,.45+f*7)
        for(let x=0;x<w;x++){
          const cover=clamp(half+.5-abs(x+.5-w/2)),i=4*((oy*h+y)*m.width+ox*w+x)+3
          m.data[i]=max(m.data[i],round(235*cover))
        }
      }
    }
  }
  return art
}
export function cardArt(){
  if(cards)return cards
  const art=boughArt().mipmaps.find(m=>m.width<=2*TW),W=CW*3,data=new Uint8Array(W*2*CH*4),forms=[0,1,2,3].map(crownForm)
  for(const tx of [0,1,2,4,5,6]){
    const g=forms[habit[tx]],P=g.attributes.position.array,U=g.attributes.uv.array,C=g.attributes.color.array,I=g.index.array
    const solid=g.attributes.treeSurface.array
    const turn=tx*1.9+.4,ct=cos(turn),st=sin(turn),ox=(tx%4)*CW,oy=tx<4?CH:0,deep=new Float32Array(CW*CH).fill(-9)
    const put=(x,y,z,c)=>{const k=y*CW+x;if(z<=deep[k])return;deep[k]=z;const e=4*((y+oy)*W+x+ox);data[e]=c[0];data[e+1]=c[1];data[e+2]=c[2];data[e+3]=255}
    for(let y=0;y<CH*leaderHeight[habit[tx]];y++){
      const f=y/(CH*leaderHeight[habit[tx]]),R=(.0124-.0103*f)/.5*CW
      for(let x=floor(CW/2-R);x<=CW/2+R;x++){
        const n=(x-CW/2)/R,k=(.6+.5*noise(x*.7,y*.09))*(1-.55*n*n)
        put(x,y,.01,[toByte(.098*k),toByte(.078*k),toByte(.063*k)])
      }
    }
    // Seen a little from above, as the far slopes are.
    const X=i=>((P[3*i]*ct-P[3*i+2]*st)/.5+.5)*CW,Z=i=>P[3*i]*st+P[3*i+2]*ct
    for(let t=0;t<I.length;t+=3){
      const [a,b,c]=[I[t],I[t+1],I[t+2]],za=Z(a),zb=Z(b),zc=Z(c),xa=X(a),xb=X(b),xc=X(c)
      const ya=(P[3*a+1]-za*.12)*CH,yb=(P[3*b+1]-zb*.12)*CH,yc=(P[3*c+1]-zc*.12)*CH,area=(xb-xa)*(yc-ya)-(xc-xa)*(yb-ya)
      if(abs(area)<.5)continue
      const cap=solid[a]>.5,under=!cap&&U[2*a+1]<.5&&area<0
      for(let y=max(0,floor(min(ya,yb,yc)));y<=min(CH-1,max(ya,yb,yc));y++)for(let x=max(1,floor(min(xa,xb,xc)));x<=min(CW-2,max(xa,xb,xc));x++){
        const p=((xb-x)*(yc-y)-(xc-x)*(yb-y))/area,q=((xc-x)*(ya-y)-(xa-x)*(yc-y))/area,w=1-p-q
        if(p<0||q<0||w<0)continue
        const z=za*p+zb*q+zc*w
        if(z<=deep[y*CW+x])continue
        const u=U[2*a]*p+U[2*b]*q+U[2*c]*w,v=U[2*a+1]*p+U[2*b+1]*q+U[2*c+1]*w
        const s=4*(floor(v*art.height)*art.width+floor(u*art.width))
        if(!cap&&art.data[s+3]<96)continue
        const k=(C[3*a]*p+C[3*b]*q+C[3*c]*w)*(.62+.38*smooth(-.12,.16,z)),m=under?.16:1
        if(cap){
          // The same roof/belly profile as the live crown shader, baked into
          // the card so snow on the same branches fades with the crown.
          const tile=u*4-floor(u*4),arc=clamp((tile-.076)/.848),along=clamp((v-.038)/.42)
          const roof=smooth(.06,.92,arc),contact=(1-smooth(.03,.65,arc))*sin(PI*along)
          const q=k*(.85+.15*sin(PI*along))*(1-.42*contact)
          put(x,y,z,[toByte(.91*q*mix(.69,1.06,roof)),toByte(.96*q*mix(.77,1.045,roof)),toByte(q*mix(.87,1.02,roof))])
        }else put(x,y,z,[toByte(linear[art.data[s]]*k*m),toByte(linear[art.data[s+1]]*k*m),toByte(linear[art.data[s+2]]*k*m)])
      }
    }
  }
  for(const g of forms)g.dispose()
  return cards=distantFirs(picture(data,W,2*CH,.31))
}
