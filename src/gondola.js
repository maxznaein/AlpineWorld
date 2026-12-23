// The gondola: where its line runs and how a cabin moves along it. Pure:
// no DOM and no Three.js, so the forest, the tests and the ride share it.
//
// A detachable monocable gondola. The top section is drawn and ridden: a
// straight line from a mid station up to the top station on the left of
// the upper run, two ropes `gauge` apart, steel towers between. The rope
// runs at `speed`; in a station a cabin lets go of it, slows on tyres to a
// walking pace past the platform, goes round the bullwheel and is sped up
// again before it grips the rope on the way out.
const {abs,max,min,sin,cos,PI}=Math
const clamp=(x,a=0,b=1)=>min(b,max(a,x)),mix=(a,b,k)=>a+(b-a)*k
const smooth=(a,b,v)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)}
// Kept clear of a rider: trails.js `reach` (the side bound, 3.45 m, and 0.75 m more).
const reach=4.2

export const gauge=6,speed=6,hang=3.23,creep=.5
// Station: the bullwheel at s=0, a creep past the platform, then the tyres
// that take a cabin between creep and rope speed, out to the mouth.
export const wheel=gauge/2,platform=6,tyres=12,mouth=platform+tyres
// Rope between the two mouths, and the towers along it (distance from the top mouth).
export const span=270,length=span+2*mouth,towerAt=[40,90,140,186,226]
// Between towers the rope hangs a little below the straight line.
export const sagOf=l=>.016*l
// Height of the cabin floor under the rope, and the clearance it keeps over
// open snow and over the forest it crosses.
export const floor=3.38,clear=8,forest=14,tallest=40
// The top bullwheel, metres down the run; the summit gondola's end tower (scenery.js Lift) to keep away from.
export const top=78
const summit={x:-69,d:87}
// The summit gondola's two ropes (scenery.js Lift): from its tower, middle(87)+21 high, to (51, 20.25) at d=-7,
// sagging 5.41 m, 2.76 m either side; its cabins hang 3.4 m under them.
const sky={x:51,d:-7,y:20.25,sag:5.41,gap:2.76,cx:.618,cd:.786,cabin:3.4}
// A station's footprint, from its wheel toward the line (u) and across (l).
const foot={u0:-wheel-3,u1:mouth+2,l:gauge/2+3.5},cut=36,rise=.3

// Where the line runs, chosen on the natural snow (trails.js calls this
// with `terrain`, before any grooming). Its frame: `T` the top bullwheel,
// `o` the unit direction down the line toward the mid station, `n` across
// it toward the piste; `at(s,l)` a point s down the line and l across.
// Out of everyone's way: the stations and the towers stand clear of the
// band a rider can reach and of the summit gondola. Of the lines that do,
// the one that keeps closest to the piste, so the run is in view.
export function gondolaPlan(center,half,terrain,blend=1){
  const edge=d=>center(d)-half(d),off=(p)=>abs(p.x-center(p.d))-half(p.d)
  const frame=(T,M)=>{
    const ox=(M.x-T.x)/length,od=(M.d-T.d)/length
    return {T,M,ox,od,nx:od,nd:-ox,at:(s,l=0)=>({x:T.x+ox*s+od*l,d:T.d+od*s-ox*l})}
  }
  // The summit gondola's cabins pass over a station roof with room to spare, or not over it at all.
  const high=terrain(center(summit.d),summit.d)+21
  const overhead=(p,roof)=>{
    let v=1e9
    for(const g of [-sky.gap,sky.gap]){
      const ax=summit.x+g*sky.cx,ad=summit.d+g*sky.cd,ex=sky.x-summit.x,ed=sky.d-summit.d
      const t=clamp(((p.x-ax)*ex+(p.d-ad)*ed)/(ex*ex+ed*ed))
      if(Math.hypot(ax+ex*t-p.x,ad+ed*t-p.d)>8)continue
      v=min(v,high+(sky.y-high)*t-sky.sag*sin(PI*t)-sky.cabin-roof-2.5)
    }
    return v
  }
  const room=(f,s0,dir)=>{
    let v=1e9,y=-1e9
    for(let u=mouth-2;u<=mouth+3;u+=1)for(const l of [-gauge/2-1,-gauge/2+1,gauge/2-1,gauge/2+1]){const p=f.at(s0+dir*u,l);y=max(y,terrain(p.x,p.d))}
    for(let u=foot.u0;u<=foot.u1;u+=1.5)for(const l of [-foot.l,0,foot.l]){
      const p=f.at(s0+dir*u,l)
      v=min(v,off(p)-reach-1,52-off(p),Math.hypot(p.x-summit.x,p.d-summit.d)-5,overhead(p,y+.3+hang+2.65))
    }
    return v
  }
  // The nearest spot to a tower's place along the line where its foot and crossarm are clear.
  const spot=(f,s0)=>{
    for(let j=0;j<=10;j++){
      const s=s0+(j%2?1:-1)*Math.ceil(j/2)*4
      if(s<mouth+20||s>length-mouth-20)continue
      // Its foot stays on the snow mesh too, which ends 56.8 m off the piste (alpine.js snowChunk).
      if([-gauge/2-1,0,gauge/2+1].every(l=>[-2,2].every(e=>off(f.at(s+e,l))>reach+1))&&off(f.at(s))<54)return s
    }
    return null
  }
  let best=null
  for(const offT of [12,14,16,19,23,28])for(let offM=10;offM<=50;offM+=2){
    const T={x:edge(top)-offT,d:top},M={x:0,d:top+length}
    for(let k=0;k<4;k++){M.x=edge(M.d)-offM;M.d=top+Math.sqrt(length*length-(M.x-T.x)**2)}
    const f=frame(T,M),towers=towerAt.map(u=>spot(f,mouth+u))
    let far=0
    for(let s=0;s<=length;s+=6)far=max(far,off(f.at(s)))
    const bad=max(0,-room(f,0,1))+max(0,-room(f,length,-1))+towers.filter(t=>t==null).length*.04
    const score=bad*1e3+far
    // Where the piste swings under the line and no foot is clear, that tower is left out and the span is longer.
    if(!best||score<best.score)best={score,f,towers:towers.filter((t,i)=>t!=null&&(i===0||towers[i-1]==null||t-towers[i-1]>25))}
  }
  const {f,towers}=best
  // Each station stands on a level pad at the height of the snow just
  // outside its mouth, so the rope leaves it over open ground; the back of
  // the station is built up on a bank where the slope falls away.
  const pads=[[0,1],[length,-1]].map(([s0,dir])=>{
    let y=-1e9
    for(let u=mouth-2;u<=mouth+3;u+=1)for(const l of [-gauge/2-1,-gauge/2+1,gauge/2-1,gauge/2+1]){const p=f.at(s0+dir*u,l);y=max(y,terrain(p.x,p.d))}
    return {s:s0,dir,y}
  })
  // Lay the pads into the snow, outside `reach` only: the piste and the band beside it keep every height.
  function lay(x,d,y,v,w){
    if(v<=w+reach)return y
    const dx=x-f.T.x,dd=d-f.T.d,s=dx*f.ox+dd*f.od,l=abs(dx*f.nx+dd*f.nd)
    const keep=smooth(w+reach,w+reach+blend,v)
    for(const p of pads){
      const u=p.dir*(s-p.s)
      if(u<foot.u0-6||u>foot.u1+cut+6||l>foot.l+6)continue
      const k=(1-smooth(0,5,foot.u0-u))*(1-smooth(0,5,u-foot.u1))*(1-smooth(foot.l,foot.l+5,l))*keep
      y+=k*(p.y-y)
      // Out of the mouth a cutting keeps the bank below the rope where it rises steeply.
      const top=p.y+rise*max(0,u-foot.u1),q=(1-smooth(gauge/2+2,gauge/2+5,l))*(1-smooth(foot.u1+cut-10,foot.u1+cut,u))*keep
      return y>top?y+q*(top-y):y
    }
    return y
  }
  return {...f,towers,pads,lay}
}

// The snow mesh is a few metres coarse this far off the piste (alpine.js
// snowChunk), so it adds columns where the pads and the tower feet are
// laid: `ks` across row d from `x(d)`, in the rows `from`..`to`.
export function padSeams(f){
  const axis=d=>f.T.x+f.ox*(d-f.T.d)/f.od,across=l=>l.map(v=>v/f.od),out=[]
  // The deck and its cutting are level across to |l| 6.5 and 5, then fall off over five metres.
  const pad=across([-11.5,-9,-7.5,-6.5,-5,5,6.5,7.5,9,11.5])
  for(const p of f.pads){
    let a=1e9,b=-1e9
    for(const u of [foot.u0-5,foot.u1+cut+5])for(const l of [-11.5,11.5]){const q=f.at(p.s+p.dir*u,l);a=min(a,q.d);b=max(b,q.d)}
    out.push({from:a-.5,to:b+.5,x:axis,ks:pad})
  }
  // Under the line, for the tower feet (1.9 m square).
  out.push({from:f.T.d-3,to:f.M.d+3,x:axis,ks:across([-1,0,1])})
  return out
}

// A line somebody else has laid (open-lifts.js) brings its own `length` in whole metres, its number of `cabins` and
// how high they hang over the forest (`over`: nothing grows under that one).
const metres=f=>f.length??length
const lines=new WeakMap()
// The whole line for a course, with its towers raised until the cabins
// clear the snow and the trees. Station platforms are level; tower `y` is
// the rope over its sheaves.
export function gondolaLine(c){
  let line=lines.get(c)
  if(!line){line=build(c);lines.set(c,line)}
  return line
}
function build(c){
  const f=c.lift,length=metres(f),wood=f.over??forest,ground=(s,l)=>{const p=f.at(s,l);return c.heightAt(p.x,p.d)}
  const stations=f.pads.map(p=>{
    let low=1e9
    for(let u=foot.u0;u<=foot.u1;u+=1.5)for(const l of [-foot.l,0,foot.l])low=min(low,ground(p.s+p.dir*u,l))
    return {s:p.s,dir:p.dir,y:p.y+.3,low}
  })
  // Supports along the rope: the two mouths, fixed at the station rail, and the towers.
  const pts=[{s:mouth,y:stations[0].y+hang,fixed:true},...f.towers.map(s=>({s,y:ground(s,0)+12})),{s:length-mouth,y:stations[1].y+hang,fixed:true}]
  const need=(s,l)=>{
    const p=f.at(s,l),v=abs(p.x-c.center(p.d))-c.half(p.d),near=min(s-mouth,length-mouth-s)
    // The rope leaves a station low and climbs; the forest is cleared round its foot.
    return ground(s,l)+floor+.3*smooth(1,4,near)+(v>1?mix(clear,wood,smooth(70,120,near)):clear)*smooth(8,90,near)
  }
  // What each metre of rope must clear, both ropes and both sides of a cabin.
  const Q=new Float64Array(length+1)
  for(let s=mouth;s<=length-mouth;s++){let q=-1e9;for(const l of [-gauge/2-1,-gauge/2+1,gauge/2-1,gauge/2+1])q=max(q,need(s,l));Q[s]=q}
  // The rope's line: a smooth curve over all of that, with room for its sag.
  // The towers stand on it, so the rope bends only a little over each one.
  const blur=(a,r)=>{const b=a.slice();for(let i=mouth;i<=length-mouth;i++){let t=0,n=0;for(let j=max(mouth,i-r);j<=min(length-mouth,i+r);j++){t+=a[j];n++}b[i]=t/n}return b}
  const want=Q.map(q=>q+2)
  let Y=Float64Array.from(want)
  for(let k=0;k<8;k++){Y=blur(Y,20);for(let i=mouth;i<=length-mouth;i++)Y[i]=max(Y[i],want[i])}
  Y=blur(Y,20)
  let lift=0
  for(let i=mouth;i<=length-mouth;i++)lift=max(lift,want[i]-Y[i])
  for(let i=mouth;i<=length-mouth;i++)Y[i]+=lift
  // Out of each station it climbs from the level rail along an easy curve.
  const rails=[stations[0].y+hang,stations[1].y+hang],H=40
  for(const k of [0,1]){
    const a=k?length-mouth:mouth,b=k?a-H:a+H,y1=Y[b],m1=(Y[b+(k?-1:1)]-Y[b-(k?-1:1)])/2*H
    for(let u=0;u<H;u++){
      const i=k?a-u:a+u,t=u/H
      Y[i]=max(want[i]-1.5,rails[k]*(2*t*t*t-3*t*t+1)+y1*(-2*t*t*t+3*t*t)+m1*(t*t*t-t*t))
    }
  }
  for(const p of pts)if(!p.fixed)p.y=min(Y[Math.round(p.s)],ground(p.s,0)+tallest)
  // Rope (or station rail) height at s. Each span hangs in a parabola; over
  // a tower's sheave train, and where the rope leaves the station rail, one
  // curve eases into the next so a cabin never jolts over a support.
  const rail=[stations[0].y+hang,stations[1].y+hang]
  const spanY=(i,s)=>{
    if(i<1)return rail[0]
    if(i>=pts.length)return rail[1]
    const a=pts[i-1],b=pts[i],L=b.s-a.s,t=(s-a.s)/L
    return mix(a.y,b.y,t)-4*sagOf(L)*t*(1-t)
  }
  // The curve off the rail is as long as the first span allows.
  const ease=[min(34,pts[1].s-mouth-8),min(34,length-mouth-pts.at(-2).s-8)]
  // u metres out of station k: a cubic from the level rail to the first span, matching its height and slope.
  const off=(k,u,i)=>{
    const E=ease[k],at=k?length-mouth-E:mouth+E,dir=k?-1:1,y1=spanY(i,at),m1=(spanY(i,at+dir*.01)-spanY(i,at-dir*.01))/.02*E,t=u/E
    return rail[k]*(2*t*t*t-3*t*t+1)+y1*(-2*t*t*t+3*t*t)+m1*(t*t*t-t*t)
  }
  function ropeY(s){
    if(s<=mouth)return rail[0]
    if(s>=length-mouth)return rail[1]
    let i=0
    while(i<pts.length&&pts[i].s<=s)i++
    // Span i runs from support i-1 to support i; ease across a tower's
    // sheave train, and off the level rail at a station's mouth.
    const back=s-pts[i-1].s,ahead=pts[i].s-s,e=8,n=pts.length
    if(i===1&&back<ease[0])return off(0,back,1)
    if(i===n-1&&ahead<ease[1])return off(1,ahead,n-1)
    if(back<e&&i>1)return mix(spanY(i-1,s),spanY(i,s),smooth(-e,e,back))
    if(ahead<e&&i<n-1)return mix(spanY(i,s),spanY(i+1,s),smooth(-e,e,-ahead))
    return spanY(i,s)
  }
  // Then the rope as drawn is held to all of it: where a span comes too
  // low, the support nearer the dip goes up more, as a lever would.
  for(let pass=0;pass<120;pass++){
    let moved=false
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i]
      let lack=0,at=.5
      for(let s=Math.ceil(a.s);s<=b.s;s++){const e=Q[s]-ropeY(s);if(e>lack){lack=e;at=(s-a.s)/(b.s-a.s)}}
      if(lack<.01)continue
      for(const [p,w] of [[a,1-at],[b,at]]){
        if(p.fixed)continue
        const top=ground(p.s,0)+tallest
        if(p.y<top){p.y=min(top,p.y+(lack+.1)*max(w,.25));moved=true}
      }
    }
    if(!moved)break
  }
  const towers=pts.slice(1,-1).map(p=>{const q=f.at(p.s);return {s:p.s,x:q.x,d:q.d,y:p.y,ground:ground(p.s,0)}})
  // Cabins keep the rope's speed along the rope itself, up and down its
  // slopes: distance along it from the top mouth, metre by metre.
  const n=length-2*mouth,arcs=new Float64Array(n+1)
  for(let i=1;i<=n;i++)arcs[i]=arcs[i-1]+Math.hypot(1,ropeY(mouth+i)-ropeY(mouth+i-1))
  const along=a=>{
    a=clamp(a,0,arcs[n])
    let lo=0,hi=n
    while(hi-lo>1){const m=(lo+hi)>>1;if(arcs[m]<=a)lo=m;else hi=m}
    return mouth+lo+(a-arcs[lo])/(arcs[hi]-arcs[lo])
  }
  return {...f,stations,towers,ropeY,ground,length,arc:arcs[n],along,...timing(arcs[n],f.cabins)}
}

// One trip round the loop, in seconds, and its pieces. A cabin's phase τ
// runs: up the rope from the mid station's mouth to the top's, through the
// top station, down the rope, through the mid station.
const ramp=2*tyres/(speed+creep),walk=platform/creep,turn=PI*wheel/creep
export const through=2*ramp+2*walk+turn,cabins=22
// The rope's own length decides the rest (`timing`, per line): `rope`
// seconds on each side, `cycle` for the whole loop, a cabin out of each
// station every `interval`, and the player's `ride` from the mid
// station's platform, doors closing, to the top's as the doors open.
function timing(arcLength,n=cabins){
  const rope=arcLength/speed,cycle=2*rope+2*through,from=cycle-ramp-walk+walk*.55,to=cycle+rope+ramp+walk*.4
  return {rope,cycle,cabins:n,interval:cycle/n,ride:{from,to,time:to-from}}
}
// Where along a station a cabin is, t seconds after it reached the mouth
// coming in: u metres in from the mouth along the rail (or round the wheel
// as `a`, radians), speed and acceleration along its path.
export function inStation(t){
  const acc=(speed-creep)/ramp
  if(t<ramp)return {u:speed*t-acc*t*t/2,v:speed-acc*t,a:-acc,side:1}
  t-=ramp
  if(t<walk)return {u:tyres+creep*t,v:creep,a:0,side:1}
  t-=walk
  if(t<turn)return {u:mouth,round:t/turn,v:creep,a:0,side:0}
  t-=turn
  if(t<walk)return {u:mouth-creep*t,v:creep,a:0,side:-1}
  t-=walk
  const k=min(t,ramp)
  return {u:tyres-creep*k-acc*k*k/2,v:creep+acc*k,a:acc,side:-1}
}
// The doors stand open along the platform: they open as a cabin coming
// in slows to a walk and close before it speeds up to leave.
export const doors=t=>{
  const w=t-ramp
  return smooth(0,1.6,w)*(1-smooth(walk*2+turn-2.4,walk*2+turn-.6,w))
}
// A cabin at phase τ: distance s from the top wheel along the line, l
// across it (the up rope is on the piste side, +l), height of the grip,
// speed, acceleration along the way it goes, which way it heads (dir: +1
// down the line, -1 up it), and whether it is in a station.
export function cabinAt(line,tau,out={}){
  const {rope,cycle,arc}=line
  tau=((tau%cycle)+cycle)%cycle
  out.doors=0;out.station=null;out.turn=null
  if(tau<rope){
    out.s=line.along(arc-speed*tau);out.l=gauge/2;out.v=speed;out.a=0;out.dir=-1
  }else if(tau<rope+through){
    stationAt(line,0,tau-rope,out)
  }else if(tau<2*rope+through){
    out.s=line.along(speed*(tau-rope-through));out.l=-gauge/2;out.v=speed;out.a=0;out.dir=1
  }else stationAt(line,1,tau-2*rope-through,out)
  out.y=line.ropeY(out.s)
  return out
}
// Top station (k=0) comes in on +l going up the line; mid (k=1) on -l going down.
function stationAt(line,k,t,out){
  const q=inStation(t),sign=k?1:-1,inSide=k?-1:1,{length}=line
  out.station=k;out.doors=doors(t);out.v=q.v;out.a=q.a
  if(q.round!=null){
    // Round the wheel: from the arriving rail to the leaving one.
    const a=q.round*PI
    out.s=k?length+wheel*sin(a):-wheel*sin(a)
    out.l=inSide*wheel*cos(a)
    out.dir=0
    out.turn=a
  }else{
    out.turn=null
    out.s=k?length-mouth+q.u:mouth-q.u
    out.l=q.side>0?inSide*gauge/2:-inSide*gauge/2
    out.dir=q.side>0?sign:-sign
  }
  return out
}
// Plan heading (radians, three.js yaw of a cabin facing its way) at phase τ.
export function heading(line,tau){
  const a=cabinAt(line,tau-.25,{}),b=cabinAt(line,tau+.25,{})
  const pa=line.at(a.s,a.l),pb=line.at(b.s,b.l),dx=pb.x-pa.x,dz=-(pb.d-pa.d)
  return Math.atan2(dx,dz)
}
// Whether a tree of height h at (x, d) would stand in a station, on a
// tower or up into the cabins and ropes: the forest leaves it out.
export function gondolaClear(c,x,d,h,r=1){
  const line=gondolaLine(c),dx=x-line.T.x,dd=d-line.T.d
  const s=dx*line.ox+dd*line.od,l=dx*line.nx+dd*line.nd
  if(s<-wheel-6-r||s>length+wheel+6+r||abs(l)>gauge/2+3+r)return false
  if(s<mouth+3+r||s>length-mouth-3-r)return true
  for(const t of line.towers)if(abs(s-t.s)<3+r&&abs(l)<gauge/2+2+r)return true
  return c.heightAt(x,d)+h>line.ropeY(s)-floor-1.5
}
