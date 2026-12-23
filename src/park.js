// The terrain park of Snow park mode (makeCourse(..., 'park')). Three lines
// side by side down the run, small (green), medium (blue) and large (black),
// each marked at its entrance: boxes, rails, jibs, a wall-ride, rollers and
// kickers sized for the line. A halfpipe is cut into the lower park and the
// line runs on from it to the big air (trails.js kickerAt).
//
// Pure numbers on the course and the rider state, seeded on a stream of its
// own (the course's own random order is untouched), so a race, a ghost and
// every client see the same park. No three.js, no clock.
//
//   layout(c, natural)  the park for a course; natural(x,d) is the snow
//                       without it. trails.js keeps it as c.layout and
//                       calls layout.terrain() once in terrain().
//   mount(r,c,u,emit)   physics.js, after the rider has moved: onto a rail,
//                       box, jib or the wall, or down into the pipe.
//   ride(r,c,u,dt,...)  physics.js, instead of the snow, for a rider who is
//                       on a feature (r.grind) or in the pipe (r.pipe).
//   hold(r,c)           in the air off the pipe's lip (r.pipeAir).
//   height(r,c)         how high an air is: over the pipe, from its coping.
//   landed(r,c,fell)    back on the snow: into the pipe if that is where.
//   pilot(c,r,line)     a scripted rider for each line (tests, co-op).
//
// Snow (ramps, decks, kickers, rollers, the pipe) is height, so the snow
// mesh, the camera and the physics all agree. Rails, boxes, jibs and the
// wall are objects with a top line; they are not solids (solids.js): a rider
// who rides into one's side at speed falls (crash.js), slower they are
// pushed off it with a stagger, and from the front the lead-in ramp puts
// them on it.
import * as tricks from './tricks.js'
const {abs,min,max,sin,cos,sqrt,atan,atan2,asin,hypot,exp,floor,round,PI}=Math
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v
const mix=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)}
const damp=(a,b,rate,dt)=>mix(a,b,-Math.expm1(-dt*rate))
const wrap=a=>((a+PI)%(2*PI)+2*PI)%(2*PI)-PI
function random(seed){
  return ()=>{
    seed=(seed+0x6D2B79F5)|0
    let t=Math.imul(seed^(seed>>>15),1|seed)
    t=(t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/4294967296
  }
}

// The three lines, as real parks sign them. `side` is where the lane is
// across the run, looking down it.
export const lines=[
  {id:'S',name:'Small',color:'#2f9e57',side:-1,mult:.75},
  {id:'M',name:'Medium',color:'#2468d0',side:0,mult:1},
  {id:'L',name:'Large',color:'#15181d',side:1,mult:1.35}
]
// What each feature is called, what it is to ride (jib: the contact it
// gives, which decides how it slides and balances), and its points.
export const kinds={
  box:{name:'Flat box',jib:'box',points:80},
  downbox:{name:'Down box',jib:'box',points:110},
  cbox:{name:'C-box',jib:'box',points:130},
  rail:{name:'Flat rail',jib:'rail',points:120},
  downrail:{name:'Down rail',jib:'rail',points:160},
  kink:{name:'Kinked rail',jib:'rail',points:200},
  rainbow:{name:'Rainbow rail',jib:'rail',points:180},
  log:{name:'Log jib',jib:'log',points:90},
  tube:{name:'Tube jib',jib:'tube',points:100},
  wall:{name:'Wall-ride',jib:'wall',points:120},
  kicker:{name:'Kicker'},
  rollers:{name:'Rollers'}
}
// Half the width of what the rider stands on, how far off its line a rider
// can still get on, and how quickly a lean runs away (1/s) on each contact.
export const jibs={
  box:{w:.3,lock:.5,tip:.95,drag:.8},
  rail:{w:.035,lock:.36,tip:1.35,drag:.55},
  log:{w:.2,lock:.42,tip:1.2,drag:.9},
  tube:{w:.33,lock:.55,tip:1.25,drag:.75},
  wall:{w:.3,lock:.55,tip:1,drag:.95}
}
// Sizes by line (S, M, L; null where a line has none). h: the top above the
// snow, e: at the end of a down feature, deck: the raised snow deck a down
// feature starts from, arch: the rise in the middle, flat: the flat part of
// a kink, len: metres; kickers by the height of the lip.
const sizes={
  box:[{h:.32,len:6},{h:.55,len:8},null],
  downbox:[{deck:.75,e:.22,len:6.5},{deck:1.15,e:.3,len:8},null],
  cbox:[{h:.25,arch:.3,len:6},{h:.4,arch:.5,len:8},null],
  rail:[null,{h:.62,len:8},{h:.95,len:10}],
  downrail:[null,null,{deck:1.65,e:.45,len:10}],
  kink:[null,{deck:.85,e:.3,len:9,flat:3.5},{deck:1.4,e:.45,len:11,flat:4}],
  rainbow:[null,null,{h:.75,arch:.75,len:10}],
  log:[{h:.38,len:6},null,null],
  tube:[null,{h:.62,len:7},{h:.85,len:8}],
  wall:[null,{h:.35,arch:1,len:8,tall:2.4},{h:.4,arch:1.45,len:9,tall:3}],
  kicker:[{size:1},{size:1.75},{size:2.55}],
  rollers:[{size:.5,n:3},{size:.75,n:3},null]
}
// What each line is built from. Every kind comes round before any repeats.
const pools=[
  ['box','log','cbox','downbox','rollers','kicker'],
  ['box','rail','downbox','kink','cbox','tube','wall','rollers','kicker'],
  ['rail','downrail','kink','rainbow','tube','wall','kicker']
]
// The halfpipe: metres of full depth by the run's length, the drop-in deck,
// the exit, and the stretch either side where the snow is laid straight.
export const pipeSize={min:150,max:210,share:.15,drop:30,exit:24,blend:20,vert:.45}
// Where the park starts and the boards stand.
export const entrance=86,firstFeature=100
// Lanes this far apart or more sit side by side; closer, the lines follow
// one another down the middle.
export const laneGap=4.6

export function lane(c,line,d,narrow=false){
  if(narrow)return 0
  return lines[line].side*clamp(.58*c.half(d),laneGap,7.6)
}
// The top line of a jib feature: a polyline of [t, y] (t 0..1 along it,
// y world height), so physics and the drawing read the same numbers.
function topLine(kind,s,nA,nB,natural,f){
  const pts=[]
  if(s.deck!=null&&kind==='kink'){
    const tk=s.flat/s.len,nK=natural(mix(f.xa,f.xb,tk),mix(f.d0,f.d1,tk))
    pts.push([0,nA+s.deck+.03],[tk,nK+s.deck+.03],[1,nB+s.e])
  }else if(s.deck!=null)pts.push([0,nA+s.deck+.03],[1,nB+s.e])
  else if(s.arch){
    for(let i=0;i<=12;i++){const t=i/12;pts.push([t,mix(nA,nB,t)+s.h+s.arch*sin(PI*t)])}
  }else pts.push([0,nA+s.h],[1,nB+s.h])
  return pts
}
export function topAt(f,t){
  const p=f.pts
  if(t<=p[0][0])return p[0][1]
  for(let i=1;i<p.length;i++)if(t<=p[i][0]){const a=p[i-1],b=p[i];return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0])}
  return p.at(-1)[1]
}
// Rise per metre along the top at t.
export function slopeAt(f,t){
  const p=f.pts
  let i=1
  while(i<p.length-1&&t>p[i][0])i++
  return (p[i][1]-p[i-1][1])/((p[i][0]-p[i-1][0])*f.len)
}
// Along (q, metres from the start) and across (e, + to the right looking
// down the feature) a feature's line.
export function local(f,x,d,out={}){
  const rx=x-f.xa,rd=d-f.d0
  out.q=rx*f.ex+rd*f.ed
  out.e=rx*f.ed-rd*f.ex
  return out
}

export function layout(c,natural,{narrow=null}={}){
  const rng=random((c.seed*7919+4111)|0)
  const scale=(c.tuning?.jumps??100)/100
  const K=c.kicker
  // The pipe ends a run-out above the big air's in-run (a longer one on a
  // longer run), so riders come to the lip about as fast as they always have.
  const end=K?K.d+K.from-clamp((c.length-900)*.2,20,80):c.length-110
  const full=round(clamp(c.length*pipeSize.share,pipeSize.min,pipeSize.max))
  const b=end,d1=b-pipeSize.blend,p1=d1-pipeSize.exit,p0=p1-full,d0=p0-pipeSize.drop,a=d0-pipeSize.blend
  const linesEnd=a-8
  // Side by side where the run is wide enough all the way down the lines.
  let thin=narrow
  if(thin==null){thin=false;for(let d=firstFeature;d<linesEnd;d+=10)if(.58*c.half(d)<laneGap)thin=true}
  const items=[],features=[]
  const at=(line,d)=>lane(c,line,d,thin)
  // Footprints, as offsets from the middle, so two never share snow.
  const clash=it=>items.some(o=>o.from<it.to+2&&it.from<o.to+2&&o.lo<it.hi+.6&&it.lo<o.hi+.6)
  // Kickers and rollers are wider than a lane: kept in from the edge.
  const inside=(x,from,to,reach)=>{
    let h=99
    for(let d=from;d<=to;d+=4)h=min(h,c.half(d))
    const lim=max(0,min(h,c.half(to))-reach-.3)
    return clamp(x,-lim,lim)
  }
  function make(kind,line,start){
    const s=sizes[kind][line]
    if(kind==='kicker'){
      const size=s.size*scale,sc=clamp(size/2.4,.55,1.1),lip=start+14*sc,core=1.5+.45*s.size,to=lip+3.7*sc+12+6*s.size
      const x=inside(at(line,lip),start,to,core+1.8)
      return {kind,line,name:kinds[kind].name,d:lip,x,size,sc,core,fo:1.8,from:start,to,lo:x-core-1.8,hi:x+core+1.8}
    }
    if(kind==='rollers'){
      const core=2.2,to=start+s.n*7.5+4,x=inside(at(line,start+10),start,to,core+1.4)
      return {kind,line,name:kinds[kind].name,d:start,x,n:s.n,size:s.size,core,fo:1.4,from:start,to,lo:x-core-1.4,hi:x+core+1.4}
    }
    const jib=kinds[kind].jib,J=jibs[jib],down=s.deck!=null
    const rise=down?s.deck:s.h,lr=max(4,rise*7.5),deck=down?2.6:.8
    const f0=start+lr+deck,f1=f0+s.len
    const oa=at(line,f0),ob=at(line,f1)
    const xa=c.center(f0)+oa,xb=c.center(f1)+ob
    const f={kind,line,name:kinds[kind].name,jib,...J,d0:f0,d1:f1,xa,xb,oa,ob,len:0,ex:0,ed:1,dir:0,s,
      ramp:{len:lr,deck,rise:rise-(down?0:.02),core:jib==='rail'?.9:1.05,fo:1},
      from:start,to:f1+7,lo:min(oa,ob)-1.8,hi:max(oa,ob)+1.8}
    const dx=xb-xa,dd=f1-f0
    f.len=hypot(dx,dd);f.ex=dx/f.len;f.ed=dd/f.len;f.dir=atan2(dx,dd)
    // A wall stands on the outside of the lane, just off the line ridden.
    if(jib==='wall'){f.wallSide=line===0?-1:1;f.tall=s.tall}
    const nA=natural(xa,f0),nB=natural(xb,f1)
    f.pts=topLine(kind,s,nA,nB,natural,f)
    f.snowA=nA;f.snowB=nB
    f.high=max(...f.pts.map(([t,y])=>y-mix(nA,nB,t)))
    return f
  }
  for(let line=0;line<3;line++){
    let d=firstFeature+line*7,bag=[],tries=0
    while(d<linesEnd&&tries<40){
      if(!bag.length){bag=pools[line].slice();for(let i=bag.length-1;i>0;i--){const j=floor(rng()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}}
      const kind=bag.pop()
      if(kind==='kicker'&&scale<=0)continue
      let it=make(kind,line,d)
      while(clash(it)&&it.to<linesEnd)it=make(kind,line,it.from+3)
      tries++
      if(it.to>linesEnd){if(tries>pools[line].length)break;continue}
      tries=0
      items.push(it)
      d=it.to+5+rng()*9
    }
  }
  items.sort((p,q)=>p.from-q.from)
  items.forEach((it,i)=>{it.i=i;if(it.jib){it.fi=features.length;features.push(it)}})
  // The pipe follows the run's middle, laid straight from end to end.
  const wmin=(()=>{let w=99;for(let d=d0;d<=d1;d+=4)w=min(w,c.half(d));return w})()
  const R=clamp(.36*wmin+1.05,4.1,5.2),V=pipeSize.vert,F=clamp(wmin-1.6-R-.15,1.6,4.5)
  const ya=c.middle(a),yb=c.middle(b)
  const pipe={a,d0,p0,p1,d1,b,F,R,V,H:R+V,lip:F+R,edge:F+R+.15,S:F+PI*R/2+V,ya,yb,length:full,pitch:(ya-yb)/(b-a)}
  pipe.base=d=>ya+(yb-ya)*(d-a)/(b-a)
  pipe.depth=d=>d<d0||d>d1?0:d<p0?pipe.H*(1-cos(PI*(d-d0)/(p0-d0)))/2:d>p1?pipe.H*(1+cos(PI*(d-p1)/(d1-p1)))/2:pipe.H
  // Buckets of ten metres, so the snow under any point asks only what is near.
  const from=items.length?items[0].from-2:a,to=b
  const buckets=new Map()
  for(const it of items)for(let k=floor((it.from-2)/10);k<=floor((it.to+2)/10);k++){if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(it)}
  const none=[]
  const near=d=>buckets.get(floor(d/10))||none
  // The boards at the entrance: one over each lane.
  const boards=lines.map((L,i)=>({line:i,id:L.id,name:L.name,color:L.color,d:entrance,x:c.center(entrance)+at(i,entrance)}))
  const P={lines,items,features,pipe,boards,thin,near,from,to,linesEnd,scale,
    // Medals (goals.js), in jumps: set below.
    jumps:0,plain:0,
    terrain(x,d,u,v,w,floor,y){
      if(d<from||d>to)return y
      if(d>=a)return pipeShape(pipe,d,u,v,w,y)
      for(const it of near(d)){
        if(d<it.from-1||d>it.to+1)continue
        if(it.kind==='kicker'){
          const dz=d-it.d,sc=it.sc
          if(dz>-14*sc&&dz<3.7*sc)y+=it.size*Math.pow(smooth(-14*sc,1.62*sc,dz),2.42)*(1-smooth(-.54*sc,3.7*sc,dz))*(1-smooth(it.core,it.core+it.fo,abs(u-it.x)))
        }else if(it.kind==='rollers'){
          const k=d-it.d
          if(k>0&&k<it.n*7.5)y+=it.size*.5*(1-cos(k*2*PI/7.5))*(1-smooth(it.core,it.core+it.fo,abs(u-it.x)))
        }else{
          const m=it.ramp,o=local(it,x,d,inSnow),q=o.q
          if(q<-m.len-m.deck||q>1.8)continue
          const lat=1-smooth(m.core,m.core+m.fo,abs(o.e))
          if(!lat)continue
          const k=q<-m.deck?smooth(-m.len-m.deck,-m.deck,q):1-smooth(0,1.8,q)
          y+=m.rise*k*lat
        }
      }
      return y
    }
  }
  // Medals (goals.js: P.jumps at 330 points each for gold, the big kicker
  // as two more). Measured on the line worth most, usually the large one:
  // its 50-50s (the feature, its metres, the line's multiplier) and straight
  // airs, the pipe's airs by its length, the big air. Gold is 1.4 times that,
  // so on every line it wants slides, presses, spins or grabs; plain down the
  // large line is about silver (tests/park-fixes.test.js rides both).
  // Plain 50-50s chain too (tricks.js combo). On a line whose features sit
  // so close that a plain rider links most of them, the combo is worth more
  // than gold's margin, so such a line is valued at 0.6 of its chained
  // worth: a feature counts as linked when the one before it ended (a 50-50
  // at its end, a kicker 13 m past its lip) less than 35 m up the hill.
  // tests/park-fixes.test.js rides every park in every Studio tuning.
  const TV=tricks.values,chained=i=>{
    let sum=0,k=0,end=-1e9
    for(const it of items.filter(it=>it.line===i).sort((a,b)=>a.from-b.from)){
      const f=it.jib?it:null
      k=(f?f.d0:it.d)-end<=35?k+1:1
      sum+=(f?(kinds[f.kind].points+tricks.grindValues.metre*f.len)*lines[i].mult:it.kind==='kicker'?100:0)*min(TV.comboMax,1+TV.combo*(k-1))
      end=f?f.d1:it.kind==='kicker'?it.d+13:it.to
    }
    return sum
  }
  const plain=max(...lines.map((L,i)=>max(features.filter(f=>f.line===i).reduce((s,f)=>s+kinds[f.kind].points+tricks.grindValues.metre*f.len,0)*L.mult+
    items.filter(it=>it.line===i&&it.kind==='kicker').length*100,.6*chained(i))))+6*pipe.length+300
  P.plain=round(plain)
  P.jumps=max(1,round(1.4*plain/330)-(K?2:0))
  return P
}
const tmp={},inSnow={}
// The pipe's cross-section: a flat bottom, a quarter circle and a short
// vertical to the lip, cut into a deck laid straight down the run.
export function wall(pipe,v){
  const {F,R,V,H}=pipe
  if(v<=F)return -H
  if(v<F+R)return -H+R-sqrt(max(0,R*R-(v-F)*(v-F)))
  if(v<F+R+.15)return -V*(1-(v-F-R)/.15)
  return 0
}
function pipeShape(pipe,d,u,v,w,y){
  const k=smooth(pipe.a,pipe.d0,d)*(1-smooth(pipe.d1,pipe.b,d))
  if(!k)return y
  const base=pipe.base(d),depth=pipe.depth(d)
  const cut=depth>0&&v<pipe.edge?max(-depth,wall(pipe,v)):0
  // The decks are flat across to the run's edge, then the banks take over.
  const keep=v<pipe.edge?1:1-smooth(w+.5,w+4.5,v)
  return mix(y,base+cut,k*keep)
}
// Arc length across the pipe (s, 0 in the middle) to offset and height, and
// the wall's angle there.
export function across(pipe,s,out={}){
  const {F,R,V,H}=pipe,side=s<0?-1:1,a=abs(s),arc=PI*R/2
  if(a<=F){out.u=s;out.y=-H;out.th=0}
  else if(a<=F+arc){const p=(a-F)/R;out.u=side*(F+R*sin(p));out.y=-H+R*(1-cos(p));out.th=p}
  else{out.u=side*(F+R);out.y=-V+min(V,a-F-arc);out.th=PI/2}
  out.side=side
  return out
}
// From an offset (and on the vertical, a height) back to arc length.
export function arcOf(pipe,u,y=null){
  const {F,R,V}=pipe,side=u<0?-1:1,a=abs(u),arc=PI*R/2
  if(a<=F)return u
  if(y!=null&&y>-V)return side*(F+arc+clamp(y+V,0,V))
  return side*(F+R*asin(clamp((a-F)/R,0,1)))
}
const where={}
// Inside the pipe's full depth, between its walls.
export function inPipe(c,x,d){
  const p=c.layout?.pipe
  return !!p&&d>=p.p0&&d<=p.p1&&abs(x-c.center(d))<p.lip-.05
}

// ------------------------------------------------------------ riding it ---

// After the rider has moved: onto a feature, or into the pipe.
export function mount(r,c,u,emit,tumble,dt=1/120){
  const P=c.layout
  if(!P||r.grind||r.pipe||r.crash||r.down>0||r.ended)return false
  if(r.contact&&inPipe(c,r.x,r.d))return enter(r,c,u,dt)
  // Where the pipe begins and ends its walls stand already, or still: whoever is between them slides back to the floor.
  // Climbed as snow, those walls threw a rider hundreds of metres up.
  const p=P.pipe
  if(p&&r.contact&&r.d>p.d0&&r.d<p.d1&&abs(r.x-c.center(r.d))<p.edge&&r.y<p.base(r.d)-.05){
    const v=r.x-c.center(r.d),s=Math.sign(v),out=abs(v)-p.F-.4*p.R,along=c.direction(r.d)
    if(out>0){r.x-=s*min(out,6*dt);if((r.yaw-along)*s>0)r.yaw=along}
  }
  if(r.d<P.from||r.d>P.linesEnd+10)return false
  const o=tmp
  for(const it of P.near(r.d)){
    if(!it.jib)continue
    const f=it
    if(r.lastFeature===f.fi&&r.time-r.lastAt<1.2)continue
    local(f,r.x,r.d,o)
    const t=o.q/f.len
    if(t<-.03||t>.8)continue
    const head=wrap(r.yaw-f.dir)
    const top=topAt(f,max(0,t)),dy=r.y-top
    if(abs(o.e)<=f.lock&&abs(head)<.6){
      // Rolled on from the ramp, or come down onto it from a pop or off
      // the ramp's lip (a little above it is close enough to land on).
      const fall=r.vy-r.speed*slopeAt(f,max(0,t))
      const on=r.contact?abs(dy)<.3:dy<.45&&dy>-.5&&fall<=.3
      if(on){
        // From the air it has to be come down on the right way up and
        // turned along it (tricks.js grades it as a landing): badly turned
        // or upside down is a fall, a little off glances off its side.
        const how=r.contact?'clean':tricks.arrival(r)
        if(how==='fall')return bail(r,c,f,o,emit,tumble),false
        if(how==='sketchy')return glance(r,f,o,emit),false
        lock(r,c,f,o,head,u,emit);return true
      }
    }
    // Into its side below the top: pushed off, or a fall when fast.
    side(r,c,f,o,dy,emit,tumble)
  }
  return false
}
// A rider in the feature's footprint below its top has hit its side.
function side(r,c,f,o,dy,emit,tumble){
  const t=o.q/f.len,e=o.e
  if(t<0||t>1||dy>-.12||abs(e)>f.w+.2)return
  if(r.y<c.heightAt(r.x,r.d)-.05)return
  const into=r.speed*sin(r.yaw-f.dir)*-Math.sign(e||1)
  const s=Math.sign(e)||1
  r.x+=(f.w+.3-abs(e))*s*f.ed
  r.d-=(f.w+.3-abs(e))*s*f.ex
  if(r.collision>0)return
  r.collision=.8
  // Its own word, not the piste edge's deep snow (main.js).
  emit('jib',f)
  if(abs(into)>4.5){
    const speed=r.speed
    r.speed*=.4
    tumble(r,s,emit,{kind:'solid',speed,dir:'side'})
  }else{r.wobble=1;r.speed*=.7;r.yaw=f.dir+s*.12}
}
// Pushed off to the side of a feature's top line, in the direction it leans.
function aside(r,f,s,by){r.x+=s*by*f.ed;r.d-=s*by*f.ex}
// Come down a little off: it glances off the top with a stagger and the
// rider flies on past it to the snow, where the trick is landed or not.
function glance(r,f,o,emit){
  const s=Math.sign(o.e)||1
  aside(r,f,s,f.w+.3-abs(o.e))
  r.lastFeature=f.fi;r.lastAt=r.time
  r.wobble=1;r.speed*=.8
  emit('jib',f)
}
// Come down on it upside down or turned across: the landing is a fall,
// called as one (tricks.land), and the rider goes down beside it. The drop
// to the snow after it is not another landing (r.dropped).
function bail(r,c,f,o,emit,tumble){
  const s=Math.sign(r.spin-PI*round(r.spin/PI))||Math.sign(o.e)||1
  aside(r,f,Math.sign(o.e)||s,f.w+.45-abs(o.e))
  r.lastFeature=f.fi;r.lastAt=r.time
  emit('land',r.air)
  const style=tricks.land(r,c,!!r.board)
  r.speed*=.62;r.land=1
  tumble(r,s,emit,{kind:'land',speed:r.speed/.62,dir:'side'})
  r.dropped=true
  if(style)emit('style',style)
}
function lock(r,c,f,o,head,u,emit){
  const steer=u.steer||0,air=!r.contact&&r.air>.12
  if(air)emit('land',r.air)
  // A half-turn onto it is ridden switch, as a landing would be.
  if(!r.contact&&round(r.spin/PI)%2)r.switch=!r.switch
  r.grind={fi:f.fi,q:max(0,o.q),t:max(0,o.q/f.len),off:o.e,at:r.time,armed:false,
    // A lean to start with: off the line, or not lined up with it.
    bal:clamp(o.e/f.lock*.5+head*.75,-.85,.85),worst:0,
    // Held as the rider gets on: steer turns it into a slide, tuck a nose
    // press, brake a tail press; nothing is a straight 50-50.
    slide:f.jib==='wall'?0:abs(steer)>.5?Math.sign(steer)*PI/2:0,
    press:f.jib==='wall'||abs(steer)>.5?0:u.tuck?1:u.brake?-1:0,
    switch:!!r.switch,landed:air}
  r.contact=false;r.air=0;r.vy=0;r.spin=0;r.spinVelocity=0;r.flip=0;r.flipVelocity=0;r.axis=0;r.grab=0
  r.speed*=cos(min(.6,abs(head)))
  emit('grind',f)
}
// Into the pipe from the drop-in, or back into it off the lip.
function enter(r,c,u,dt){
  const p=c.layout.pipe,dir=c.direction(r.d),x=r.x-c.center(r.d)
  const s=arcOf(p,x),w=across(p,s,where)
  const hx=r.speed*sin(r.yaw-dir),va=r.speed*cos(r.yaw-dir)
  // No faster across than the rider came: over the upright lip the division alone gave three times the speed.
  const top=min(25,r.speed)
  r.pipe={s,vs:clamp(hx/max(.3,cos(w.th)),-top,top),va:max(1,va)}
  place(r,c,u,dt)
  return true
}
// Riding a feature or the pipe, in place of the snow. True if it did.
export function ride(r,c,u,dt,emit,o,tumble){
  if(r.crash||r.down>0){if(r.grind)off(r,c,'slip',emit,tumble,o);r.pipe=null;return false}
  if(r.grind)return grind(r,c,u,dt,emit,o,tumble)
  if(r.pipe)return pipeStep(r,c,u,dt,emit,o)
  return false
}
function grind(r,c,u,dt,emit,o,tumble){
  const g=r.grind,f=c.layout.features[g.fi],assist=o?.trickassist??true
  const steer=clamp(u.steer||0,-1,1)
  if(!g.armed&&(abs(steer)<.25||r.time-g.at>.4))g.armed=true
  r.turn=damp(r.turn,g.armed?steer:0,9,dt)
  // Balance: a lean runs away by itself (quicker on a thin rail, slower
  // dragging the brake); steer leans back against it. The rail chatters a
  // little at speed. Trick assist holds the rider up as long as they do
  // not fight it.
  const chatter=.22*sin(g.q*2.7+f.fi*1.7)*smooth(4,12,r.speed)
  const tip=f.tip*(u.brake?.6:1)
  g.bal+=((assist?-1.1:tip)*g.bal+(assist?.25:1)*chatter-2.6*r.turn)*dt
  g.worst=max(g.worst,abs(g.bal))
  // Down the top line: gravity along it, the slide's own friction and drag.
  const sl=slopeAt(f,g.t),along=-sl/hypot(1,sl)
  const acc=9.81*along-f.drag-.0031*r.speed*r.speed-(u.brake?2.2:0)
  r.speed=clamp(r.speed+acc*dt,.5,40)
  const dq=r.speed*dt/hypot(1,sl)
  g.q+=dq;g.t=g.q/f.len;r.length+=dq
  g.off=damp(g.off,0,10,dt)
  const lat=g.off+.12*g.bal*f.w/.3
  r.x=f.xa+f.ex*g.q+f.ed*lat
  r.d=f.d0+f.ed*g.q-f.ex*lat
  const y=topAt(f,min(1,g.t)),ground=c.heightAt(r.x,r.d)
  r.vy=r.speed*sl/hypot(1,sl);r.y=y;r.ground=min(ground,y);r.jump=y-r.ground
  r.yaw=f.dir;r.pitch=damp(r.pitch,atan(sl),20,dt)
  // On the wall the board or skis are on the boards, the body leaning in.
  r.bank=damp(r.bank,f.jib==='wall'?-f.wallSide*1.05*smooth(0,.25,g.t)*smooth(1,.8,g.t):.3*g.bal,14,dt)
  r.slide=damp(r.slide||0,g.slide,16,dt)
  r.edge=r.lean=0;r.skid=0;r.tuck=damp(r.tuck,.35,6,dt);r.brake=damp(r.brake,0,8,dt)
  r.wobble=damp(r.wobble,abs(g.bal)*.6,6,dt)
  r.press=damp(r.press,.4+.2*abs(g.press),8,dt)
  r.top=max(r.top,r.speed)
  tricks.presses(r,u)
  if(abs(g.bal)>=1)off(r,c,'slip',emit,tumble,o)
  else if(g.t>=1)off(r,c,'end',emit,tumble,o)
  else if(u.jump&&g.armed&&g.t>.05)off(r,c,'pop',emit,tumble,o)
  u.jump=false
  return true
}
// Off a feature: ridden off its end, popped off with jump, or slipped off
// its side. The trick is scored (tricks.js) and the rider is in the air.
function off(r,c,how,emit,tumble,o){
  const g=r.grind,f=c.layout.features[g.fi]
  r.grind=null
  r.lastFeature=g.fi;r.lastAt=r.time
  const sl=slopeAt(f,min(1,g.t)),vy=r.speed*sl/hypot(1,sl)
  r.contact=false;r.air=0;r.lastTakeoff=r.time;r.takeoff=how==='pop'?1:.5
  r.vy=vy+(how==='pop'?3.4:how==='slip'?.4:0)
  r.spin=0;r.spinVelocity=0;r.grabTime=0
  tricks.takeoff(r)
  // Off the end or side, the way down is a drop, not a jump (tricks.land).
  r.dropped=how!=='pop'
  r.fromSwitch=g.switch
  const high=r.y-c.heightAt(r.x,r.d)
  const falls=how==='slip'&&(high>1||r.crash)
  const style=tricks.grind(r,c,f,g,how,falls)
  if(how==='slip'){
    const s=Math.sign(g.bal)||1
    r.x+=s*(f.w+.45)*f.ed;r.d-=s*(f.w+.45)*f.ex
    r.speed*=.8;r.wobble=1
    r.slide=0
  }
  if(how==='pop')emit('air')
  emit('style',style)
  if(falls&&!r.crash)tumble(r,Math.sign(g.bal)||1,emit,{kind:'solid',speed:r.speed,dir:'side'})
}
const wb={}
function pipeStep(r,c,u,dt,emit,o){
  const P=c.layout.pipe,p=r.pipe,board=r.board
  // Out of the bottom of the pipe: back onto the run.
  if(r.d>P.p1)return leavePipe(r,c),false
  across(P,p.s,wb)
  const side=wb.side,th=wb.th
  r.turn=damp(r.turn,clamp(u.steer||0,-1,1)*(1-.3*(r.wobble||0)),board?6.4:8.8,dt)
  // Steer turns the line across the wall: up it, along it, or back down.
  // The steeper the wall, the less an edge can turn on it.
  const V=hypot(p.va,p.vs)
  let phi=atan2(p.vs,p.va)
  phi=clamp(phi+r.turn*(board?1.43:1.62)*(1-.3*smooth(1,16,V))*(.3+.7*cos(th))*dt,-1.45,1.45)
  p.va=V*cos(phi);p.vs=V*sin(phi)
  // Down the pipe it is the run's pitch; across, the wall pulls the rider back down.
  p.va+=9.81*sin(atan(P.pitch))*dt
  p.vs-=9.81*sin(th)*side*dt
  // Tuck on the way down a wall pumps the transition for speed.
  const coming=p.vs*side<0
  if(u.tuck&&coming&&abs(p.s)>P.F)p.vs-=side*2.6*sin(2*th)*dt
  const W=hypot(p.va,p.vs)
  const loss=((board?.34:.29)+.0032*W*W+(u.brake?5.5:0))*dt
  if(W>.01){const k=max(0,W-loss)/W;p.va*=k;p.vs*=k}
  // Carving from wall to wall scrubs the speed down the pipe, so a rider
  // who does not brake still settles at a pace the walls can be ridden at.
  p.va-=(.0015*p.va*p.va+.016*p.va*abs(p.vs))*dt
  p.va=max(p.va,1.5)
  p.s+=p.vs*dt
  r.d+=p.va*dt
  r.length+=hypot(p.va,p.vs)*dt
  tricks.presses(r,u)
  const S=P.S
  if(abs(p.s)>=S){
    if(p.vs*side>0)return launch(r,c,emit),true
    p.s=side*S
  }
  place(r,c,u,dt)
  u.jump=false
  return true
}
// Where the pipe puts the rider, and how they are turned on the wall.
function place(r,c,u,dt){
  const P=c.layout.pipe,p=r.pipe,w=across(P,p.s,wb),dir=c.direction(r.d)
  const y=P.base(r.d)+w.y
  r.x=c.center(r.d)+w.u
  r.vy=(y-r.y)/dt;r.y=y;r.ground=y;r.jump=0
  r.contact=true;r.air=0
  const hx=p.vs*cos(w.th),hy=p.vs*sin(w.th)*w.side,V=hypot(p.va,p.vs)
  r.speed=V;r.top=max(r.top,V)
  r.yaw=clamp(dir+atan2(hx,p.va),-1.5,1.5)
  const beta=asin(clamp(hy/max(V,.01),-1,1))
  // The wall's normal, turned with the pipe, against the heading's own up and right.
  const ys=r.yaw,ca=cos(dir),sa=sin(dir)
  const n=[-sin(w.th)*w.side*ca,cos(w.th),sin(w.th)*w.side*sa]
  const right=[cos(ys),0,-sin(ys)],up=[-sin(beta)*sin(ys),cos(beta),-sin(beta)*cos(ys)]
  const gamma=atan2(-(n[0]*right[0]+n[2]*right[2]),n[0]*up[0]+n[1]*up[1]+n[2]*up[2])
  r.pitch=damp(r.pitch,beta,30,dt);r.bank=damp(r.bank,gamma,30,dt)
  r.edge=damp(r.edge,clamp(r.turn*.5,-.6,.6),9,dt);r.lean=damp(r.lean,r.edge,9,dt)
  r.tuck=damp(r.tuck,u.tuck?.7:0,5,dt);r.brake=damp(r.brake,u.brake?1:0,8,dt)
  r.skid=damp(r.skid,0,7,dt);r.spin=damp(r.spin,0,14,dt)
  r.wobble=damp(r.wobble,0,2.3,dt);r.land=damp(r.land,0,5.8,dt);r.takeoff=damp(r.takeoff,0,9,dt)
  r.carve=clamp(abs(r.turn)*.6);r.slide=0
}
// Off the top of the vertical: straight up, and the lip is held under the
// rider (hold) so they come back down into the pipe.
function launch(r,c,emit){
  const P=c.layout.pipe,p=r.pipe,side=p.s<0?-1:1
  r.pipe=null
  r.pipeAir={side}
  r.contact=false
  r.x=c.center(r.d)+side*P.lip
  r.y=P.base(r.d)
  r.vy=abs(p.vs)
  r.speed=p.va
  r.yaw=c.direction(r.d)
  r.air=0;r.spin=0;r.spinVelocity=0;r.lastTakeoff=r.time;r.takeoff=1;r.grabTime=0
  tricks.takeoff(r)
  emit('air')
}
// In the air off the lip: carried a little in over the transition, and
// facing down the pipe as the spin is drawn about it.
export function hold(r,c){
  const P=c.layout?.pipe,a=r.pipeAir
  if(!P||!a)return
  r.x=c.center(r.d)+a.side*(P.lip-.45*smooth(0,.45,r.air))
  r.yaw=c.direction(r.d)
}
// How high a rider in the air is, for the jump's peak (tricks.js, the
// Highest Jump board, the amplitude bonus). Over the halfpipe it counts from
// the coping, as riders measure a pipe air, never from the transition or the
// floor below: an air out of the pipe, or one dropped in from the deck.
export function height(r,c){
  const P=c.layout?.pipe
  if(!P||r.d<P.d0||r.d>P.d1||abs(r.x-c.center(r.d))>P.edge)return r.jump
  return r.y-max(r.ground,P.base(r.d))
}
// How hard a landing back on the wall is: only the part across the snow.
export function impact(r,c){
  const P=c.layout.pipe,u=r.x-c.center(r.d)
  const th=across(P,arcOf(P,u),wb).th
  return clamp(abs(r.vy*cos(th))/8)
}
// Back on the snow. Off the lip, or anywhere in the pipe, the wall takes it.
export function landed(r,c,fell){
  const a=r.pipeAir
  r.pipeAir=null
  if(!c.layout?.pipe||r.crash||r.down>0)return
  if(!a&&!inPipe(c,r.x,r.d))return
  if(r.d>c.layout.pipe.p1||r.d<c.layout.pipe.p0)return
  const P=c.layout.pipe,u=r.x-c.center(r.d),y=c.heightAt(r.x,r.d)-P.base(r.d)
  const s=arcOf(P,u,y),w=across(P,s,wb)
  r.pipe={s,vs:fell*sin(w.th)*w.side,va:max(1.5,r.speed)}
  // Straight up and straight back down is backwards: unless it spun.
  if(a)r.switch=!r.switch
}
function leavePipe(r,c){
  const P=c.layout.pipe,p=r.pipe,w=across(P,p.s,wb),dir=c.direction(r.d)
  r.pipe=null
  // Out the bottom the rider straightens up to run on down the middle.
  const hx=.3*p.vs*cos(w.th)
  r.speed=hypot(p.va,hx)
  r.yaw=clamp(dir+atan2(hx,p.va),-1.4,1.4)
  r.x=c.center(r.d)+w.u
  const y=c.heightAt(r.x,r.d),ahead=c.heightAt(r.x+sin(r.yaw)*r.speed/120,r.d+cos(r.yaw)*r.speed/120)
  r.y=y;r.ground=y;r.vy=(ahead-y)*120;r.contact=true
}
// ------------------------------------------------------------ the pilot ---

// A scripted rider for a line (0 small, 1 medium, 2 large): down its lane
// at a speed that suits it, lined up and on every feature, balanced, off
// the end, a few wall hits in the pipe, then the big air. It steers by hand
// (tick's assist off) and rides with Trick assist (o.trickassist).
export const pilotSpeed=[8.5,10.5,12.5]
export function pilot(c,r,line=1,out={steer:0,tuck:false,brake:false,jump:false}){
  const P=c.layout
  out.jump=false;out.tuck=false;out.brake=false
  if(r.crash){out.steer=1;return out}
  if(r.grind){
    const g=r.grind
    out.steer=g.armed?clamp(g.bal*1.6,-1,1):0
    return out
  }
  if(r.pipe){
    const p=r.pipe,side=p.s<0?-1:1,P2=P.pipe
    if(abs(p.vs)>.5)out.side=Math.sign(p.vs)
    const heading=out.side??=1
    // Across the flat to the next wall at about fifty degrees, then let it
    // carry, pumping down each wall.
    const phi=atan2(p.vs,p.va)
    // Enough speed across for a metre or so above the lip.
    const need=sqrt(2*9.81*(P2.H+1.2)),V=hypot(p.va,p.vs)
    out.steer=abs(p.s)<P2.F?clamp((heading*asin(clamp(need/V,0,.95))-phi)*2.4,-1,1):0
    out.tuck=p.vs*side<0&&abs(p.s)>P2.F&&abs(p.s)<P2.F+P2.R*1.3
    out.brake=V>16.5
    return out
  }
  if(!r.contact){out.steer=0;return out}
  // Where to be: on the line's lane, and lined up on the next feature well
  // before its ramp. Held there by aiming across at the line.
  let x=c.center(r.d)+lane(c,line,r.d,P?.thin),dir=c.direction(r.d+6),fast=pilotSpeed[line],near=false
  if(P){
    const pipe=P.pipe
    // Down the middle into the pipe, out of it, and over the big air.
    if(r.d>P.linesEnd-4){x=c.center(r.d);fast=r.d<pipe.b+20?13.5:99}
    // Kickers and rollers kept in from the edge: over their middle.
    for(const it of P.items)if(it.line===line&&!it.jib&&r.d>it.from-30&&r.d<it.to)x=mix(x,c.center(r.d)+it.x,smooth(it.from-30,it.from-12,r.d))
    for(const f of P.features){
      if(f.line!==line||f.d1<r.d)continue
      const start=f.d0-f.ramp.len-f.ramp.deck
      if(start-30<r.d){
        const k=smooth(start-30,start-12,r.d)
        x=mix(x,f.xa+f.ex*(r.d-f.d0)/f.ed,k);dir=mix(dir,f.dir,k);near=r.d>start-3
      }
      break
    }
    // Rollers are ridden over, not jumped: under ten metres a second.
    for(const it of P.items)if(it.kind==='rollers'&&it.line===line&&r.d>it.d-25&&r.d<it.to)fast=min(fast,8.5)
  }
  const want=dir+clamp((x-r.x)*1.8/max(r.speed,6),-.5,.5)
  out.steer=clamp((want-r.yaw)*3,-1,1)
  out.brake=!near&&r.speed>fast+1.2
  out.tuck=r.speed<4
  return out
}
