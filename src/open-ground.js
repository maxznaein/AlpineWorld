// The ground, the pistes and everything that stands on an open mountain, worked out from its plain data list. The lists,
// and what is in them, are in open-mountain.js (Tarnholt) and open-firnhallow.js. Pure and three-free, so physics, the
// map, the people and the tests can all read it.
import {clamp,mix,smooth,random,fray} from './trails.js'
import {conditions,lights} from './day.js'
import {makeWind,windOf} from './wind.js'
import {settingsFor} from './config.js'
import {villageRadius,villageSolid} from './village.js'
const {abs,min,max,sin,cos,hypot,atan,exp,round,floor,sign,ceil}=Math

const cell=2
export const bell=(v,w)=>exp(-v*v/(w*w))
const hash=(a,b)=>{const v=sin(a*12.9898+b*78.233)*43758.5453;return v-floor(v)}
// Sharp crests and rounded gullies, 0 to 1: folded noise.
export function folds(x,z){
  const i=floor(x),j=floor(z),u=x-i,v=z-j,a=u*u*(3-2*u),b=v*v*(3-2*v)
  return 1-abs(2*mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b)-1)
}
// Where the trunk that fell near this tree lies, or null: one tree in eleven has one at most, along the slope as it is and
// never near a piste. forest-floor.js draws it there and solids.js trips the rider there.
const pick=(a,b)=>{const v=sin(a*41.3+b*17.9)*43758.5453;return v-floor(v)}
export function fallen(t,{border,heightAt}){
  if(pick(t.x,t.d)>.09||t.h<6)return null
  const a=pick(t.d,t.x)*2*Math.PI,b=pick(t.x+3,t.d)*Math.PI,x=t.x+2.6*cos(a),d=t.d+2.6*sin(a),size=.75+.5*pick(t.x,t.d+5),u=2*size*cos(b),v=2*size*sin(b)
  if([-1,0,1].some(s=>border(x+s*u,d+s*v)<4))return null
  const along=heightAt(x+u,d+v)-heightAt(x-u,d-v),over=heightAt(x-v,d+u)-heightAt(x+v,d-u)
  // It would have rolled off a place steeper than 44 degrees.
  return hypot(along,over)>3.856*size?null:{x,d,size,a:b,u,v,along,over}
}
// The height down the hill for a gradient at every d.
export function profile(grade,length){
  const d0=-400,rows=ceil((length+900)/cell)+200,fall=new Float64Array(rows)
  for(let i=0,y=0;i<rows;i++){const d=d0+i*cell;fall[i]=y;if(d>=0)y-=grade(d+cell/2)*cell}
  return d=>{const f=clamp((d-d0)/cell,0,rows-1.001),i=floor(f);return fall[i]+(fall[i+1]-fall[i])*(f-i)}
}
// The mountains round the ground, on top of its own height y: `e` metres out on a side, `back` behind the summit, `over` past the valley.
export function walls(y,x,d,e,back,over,low){
  if(e>0||back>0||over>0){
    // Buttresses 250 m apart, ribs between them, and the breaks in the ribs: each about a quarter as high as it is wide.
    const broad=folds(x/250+.3,d/250),ribs=folds(x/92+4,d/92),crag=smooth(20,190,max(e,back,.35*over))*(30*ribs+9*folds(x/37,d/37+5))
    if(e>0)y+=low*(e<120?.0042*e*e:60.5+1.01*(e-120))*(1-.35*smooth(330,700,e))*(.68+.55*broad)
    if(back>0)y+=min(.006*back*back,.9*back)*(.6+.65*broad)*(1-.5*smooth(250,650,back))
    // Low in the middle, as where a valley goes on, and up to the crests on either side.
    if(over>0){const crest=over+110*sin(x/190+1)*smooth(0,400,over);y+=smooth(0,860,crest)*(1-.7*smooth(880,1500,crest))*(80+(x<60?230:310)*smooth(40,760,abs(x-60))*(1-.85*smooth(790,1130,abs(x))))*(.65+.6*broad)}
    y+=crag
  }
  // The ground ends 1536 m out, and the valley sides reach their summits before that: cut off while they still rose, every rib made a tooth.
  const behind=abs(x)-1290-75*sin(d/330+sign(x))-42*sin(d/131+x/900)
  return behind>0?y-3.4*behind*behind/(behind+45):y
}
// Metres past the edge of a strip with round ends.
function past({from:[a,b],to:[e,f],half},x,d){
  const u=e-a,v=f-b,t=clamp(((d-a)*u+(x-b)*v)/(u*u+v*v))
  return hypot(d-a-t*u,x-b-t*v)-half
}
const at=(q,a,d)=>{const f=clamp((d-q.from)/cell,0,q.count-1.001),i=floor(f);return a[i]+(a[i+1]-a[i])*(f-i)}
const far=26
const bank=24,easy={green:27,blue:9,red:2,black:1},most={green:.132,blue:.225,red:.37,black:.6}
const icy={green:0,blue:.1,red:.36,black:.46}

// Lays the mountain `map` (the list) on its `land`: hill(x, d) the height before anybody built on it, village the huts
// [d, x, size] and the `paints` they come in, `sea` the open water, ice(x, d) 1 on a frozen lake, wood and stones where trees and rocks grow and lie, blocks what else
// stands there as solids.js props with a `form` (open-marks.js), bare [d, d] where the crusted heights end.
export function layMountain(map,land){
  const {length,wide}=map,{hill,wood,stones}=land
  // The levelled yards are cut into the hill, or built up, at the height of their middle.
  const yards=map.yards.map(y=>{const [a,b]=y.from,[e,f]=y.to;return {...y,lo:min(a,e)-y.half-20,hi:max(a,e)+y.half+20,y:hill((b+f)/2,(a+e)/2)}}),levels=yards.filter(y=>y.level)
  // The big jump: a lip shovelled up over the steepest face, 16 m of run-up to 1.9 m, and cut off behind.
  const {at:[lipD,lipX],half:lip}=map.finds.find(f=>f.kind==='jump')
  function natural(x,d){
    let y=hill(x,d)
    for(const q of levels)if(d>q.lo&&d<q.hi)y=mix(q.y,y,smooth(0,20,past(q,x,d)))
    if(d>lipD-16&&d<lipD+3)y+=1.9*max(0,min(1,(d-lipD+16)/16))**2.2*(1-smooth(lipD,lipD+3,d))*(1-smooth(lip,lip+3,abs(x-lipX)))
    return y
  }

  // Each piste as tables by d: centre, its slope across, half width along x and
  // its own graded height. The bends are rounded by a running mean.
  function build(p){
    const L=p.line,a=L[0][0],b=L.at(-1)[0],n=round((b-a)/cell)+1,raw=d=>{
      if(d<=a)return L[0][1]+(L[1][1]-L[0][1])/(L[1][0]-a)*(d-a)
      if(d>=b)return L.at(-1)[1]
      let i=1;while(L[i][0]<d)i++
      return mix(L[i-1][1],L[i][1],(d-L[i-1][0])/(L[i][0]-L[i-1][0]))
    }
    // 169 terms, only 25 distinct samples. Keep the original sum order.
    const taps=new Float64Array(25)
    const r=Float64Array.from({length:n},(_,i)=>{let s=0;const w=min(22,i*cell+1,(n-1-i)*cell+1);for(let n=-12;n<=12;n++)taps[n+12]=raw(a+i*cell+n*w/6);for(let k=-6;k<=6;k++)for(let j=-6;j<=6;j++)s+=taps[k+j+12];return s/169})
    const m=Float64Array.from(r,(_,i)=>(r[min(n-1,i+1)]-r[max(0,i-1)])/(cell*(min(n-1,i+1)-max(0,i-1))))
    const q={...p,from:a,to:b,count:n,cx:r,m,y:new Float64Array(n),tilt:new Float64Array(n)}
    // Cut at every hairpin: inside one, a point lies beside both legs and takes some height from each.
    const cuts=[a];for(let i=8;i<n-8;i++)if(m[i]*m[i-1]<=0&&abs(m[max(0,i-25)])>.5&&abs(m[min(n-1,i+25)])>.5)cuts.push(a+i*cell)
    q.legs=cuts.map((lo,i)=>({...q,lo,hi:cuts[i+1]??b,q}))
    return q
  }
  const lines=map.pistes.map(build)
  // A cancelled loading card stops its own iterator, not the shared deterministic
  // job. A second entry or a synchronous map reader resumes that same job.
  function stage(build,label){
    let job,result,done=false
    function* steps(...args){
      if(done)return result
      job??=build(...args)
      while(!done){
        const part=job.next()
        if(part.done){done=true;result=part.value;job=null}
        else yield label
      }
      return result
    }
    const read=(...args)=>{if(!done)for(const _ of steps(...args)){};return result}
    return {steps,read}
  }
  // Where (x, d) is from piste q: the nearest point of its centre line, metres
  // square to it, and metres past its edge. null beyond `far`.
  function from(q,x,d,out,withCross=true){
    if(d<q.lo-far-q.half||d>q.hi+far+q.half)return null
    let f=clamp(d,q.lo,q.hi),m=at(q,q.m,f),off=x-at(q,q.cx,f)
    if(abs(off)>(q.half+far)*2.2)return null
    for(let k=0;k<3;k++){const t=((d-f)+off*m)/(1+m*m);f=clamp(f+t,q.lo,q.hi);off=x-at(q,q.cx,f);m=at(q,q.m,f)}
    const gap=hypot(off,d-f),edge=gap-q.half
    if(edge>far)return null
    out.q=q.q;out.f=f;out.edge=edge
    if(withCross){const norm=hypot(1,m);out.past=((d-f)+off*m)/norm;out.across=(off-(d-f)*m)/norm}
    return out
  }
  // The legs within reach of a point, by 64 m squares; all that are laid while the pistes are still being laid.
  let plots=null
  const around=(x,d)=>plots?plots[(clamp(floor(d/64)+8,0,down-1)*32)+clamp(floor(x/64)+16,0,31)]:laid,down=ceil(length/64)+20
  // Where pistes cross, the easier one is graded through and the other gives way.
  const laid=[],spot={}
  // The nearest piste and the metres past its `own` edge (at most `far`), past that of the `next` one and past the `edge`
  // of all together, the yards at the lifts too: the groomer rounds off the corner where two part. `hard`: how icy its colour gets, blended where two run side by side.
  function nearest(x,d,withIce=true){
    let own=far,q=null,hard=0,sum=0,next=far
    for(const l of around(x,d)){
      const p=from(l,x,d,spot,false)
      if(!p)continue
      if(l.q!==q){if(!q||p.edge<own-.3){if(q)next=own;q=l.q}else next=min(next,p.edge)}
      own=min(own,p.edge)
      if(withIce){const w=exp(-p.edge/3);sum+=w;hard+=w*icy[l.level]}
    }
    const edge=own-3*max(0,1-(next-own)/12)**2
    let yard=far;for(const y of yards)if(d>y.lo&&d<y.hi)yard=min(yard,past(y,x,d))
    return yard<edge?{q,own,next:0,edge:yard,half:14,hard:0,yard:true}:{q,own,next,edge,half:q?.half??0,hard:sum?hard/sum:0}
  }
  function ground(x,d){
    let y=0,sum=0,free=1,off=bank
    for(const q of around(x,d)){
      const s=from(q,x,d,spot)
      if(!s||s.edge>=bank)continue
      off=min(off,s.edge)
      const w=1-smooth(1,bank,s.edge),k=w*(.02+easy[q.level]*Math.exp(-s.past*s.past/8))/(1+max(0,s.edge+1.5)**2)
      y+=k*(at(q,q.y,s.f)+at(q,q.tilt,s.f)*clamp(s.across,-q.half-6,q.half+6));sum+=k;free*=1-w
    }
    const h=natural(x,d)
    if(!sum)return h
    // A station stands level right up to the piste beside it: there the piste has no bank.
    for(const q of levels)if(d>q.lo&&d<q.hi)free=mix(free,1,(1-smooth(0,12,past(q,x,d)))*smooth(0,8,off))
    return mix(y/sum,h,free)
  }
  // A piste is cut and filled: its height is the mean of the ground along some
  // metres of it, no steeper than its colour allows (what is over is taken up
  // by the metres next to it), and it leans only a quarter as much as the hill,
  // but fully where two easy ones cross: a level bench there is a blind edge for the other.
  // The easy ones are laid first; a harder one keeps their height where it meets them.
  function* survey(){
    for(const level of ['green','blue','red','black'])for(const q of lines){
      if(q.level!==level)continue
      const n=q.count,y=new Float64Array(n),run=new Float64Array(n),g=new Float64Array(n),held=new Uint8Array(n),cap=most[level]
      for(let i=0;i<n;i++){
        if((i&63)===0)yield
        const m=q.m[i],e=hypot(1,m),d=q.from+i*cell,x=q.cx[i]
        let lean=.25
        for(const p of lines)if(p!==q&&min(easy[p.level],easy[q.level])>2)for(const l of p.legs)if(from(l,x,d,spot)){
          const t=at(p,p.m,spot.f);lean=max(lean,.25+.75*(1-smooth(0,20,spot.edge))*smooth(20,60,min(spot.f-p.from,p.to-spot.f))*(t-m)**2/(1+t*t)/(1+m*m))
        }
        y[i]=ground(x,d);held[i]=laid.some(p=>(from(p,x,d,spot)?.edge??99)<q.half*.3)
        run[i]=e*cell;q.tilt[i]=lean*(natural(x+9/e,d-9*m/e)-natural(x-9/e,d+9*m/e))/18
        if(i)g[i]=y[i-1]-y[i]
      }
      // Between two places where it is held, the drop is shared out again.
      for(let a=0;a<n-1;){
        let b=a+1;while(b<n-1&&!(held[b]&&(b===a+1||!held[b+1]||held[b-1]===0)))b++
        if(b-a>2){
          const drop=y[a]-y[b]
          for(let k=0;k<40;k++)for(let i=a+1,last=g[a+1];i<b;i++){const v=g[i];g[i]=(last+2*v+g[i+1])/4;last=v}
          // Never uphill, however the ground runs.
          for(let i=a+1;i<=b;i++)g[i]=max(g[i],.04*run[i])
          // A little at a time, up and down the hill alike, so nothing is dug or filled more than it must be.
          for(let k=1;k<=48;k++){
            if((k&7)===0)yield
            const lid=cap+.4*(1-k/48),up=k%2
            for(let q=a+1;q<=b;q++){
              const i=up?a+b+1-q:q;let over=g[i]-lid*run[i];if(over<=0)continue
              if((q&63)===0)yield
              g[i]-=over
              for(let j=1;j<b-a&&over>0;j++){
                const l=i-j>a?lid*run[i-j]-g[i-j]:0,r=i+j<=b?lid*run[i+j]-g[i+j]:0,L=clamp(max(over/2,over-max(r,0)),0,max(l,0)),R=clamp(over-L,0,max(r,0))
                if(L)g[i-j]+=L;if(R)g[i+j]+=R;over-=L+R
              }
            }
          }
          let sum=0;for(let i=a+1;i<=b;i++)sum+=g[i]
          for(let i=a+1;i<b;i++)y[i]=y[i-1]-g[i]-(drop-sum)/(b-a)
        }
        a=b
      }
      for(let k=0;k<6;k++)for(let i=1,last=y[0];i<n-1;i++){const v=y[i];if(!held[i])y[i]=(last+2*v+y[i+1])/4;last=v}
      q.y.set(y);laid.push(...q.legs)
    }
  }
  // Worked out when somebody first asks: starting the game need not wait for it.
  const surveyJob=stage(function*(){
    yield* survey()
    // Stamp each sampled leg into nearby squares, instead of visiting every
    // sample for every square. Same strict overlap test; legs stay in laid order.
    const grid=Array.from({length:32*down},()=>[])
    for(const q of laid){
      const r=far+q.half
      for(let k=max(0,floor((q.lo-q.from)/cell));k<q.count&&q.from+k*cell<=q.hi;k++){
        if((k&511)===0)yield
        const x=q.cx[k],d=q.from+k*cell
        for(let j=max(0,floor((d-r)/64)+8);j<=min(down-1,floor((d+r)/64)+8);j++)
          for(let i=max(0,floor((x-r)/64)+16);i<=min(31,floor((x+r)/64)+16);i++){
            const row=grid[j*32+i],x0=(i-16)*64,d0=(j-8)*64
            if(row[row.length-1]!==q&&x>x0-r&&x<x0+64+r&&d>d0-r&&d<d0+64+r)row.push(q)
          }
      }
    }
    plots=grid
    return lines
  },'Surveying the pistes…')
  const prepare=surveyJob.read
  // Where pistes meet: every place where the snow of two begins or stops being one, those within 60 m taken together.
  let meetings=null
  function junctions(){
    if(meetings)return meetings
    const out=[]
    for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){
      const a=lines[i],b=lines[j],lo=max(a.from,b.from),hi=min(a.to,b.to),gap=d=>at(b,b.cx,d)-at(a,a.cx,d)
      let open=null,side=0
      for(let d=lo;d<=hi+cell;d+=cell){
        const on=d<=hi&&abs(gap(d))<(a.half+b.half)*1.25
        if(on&&open==null){open=d;side=d>lo?gap(d-cell):0}
        if(on||open==null)continue
        // Together from the top of either: they split here. Till the end of either: they joined there. Else they cross, or touch.
        const add=(kind,d)=>out.push({d,x:(at(a,a.cx,d)+at(b,b.cx,d))/2,kind,pistes:[a.n,b.n]})
        if(open<=lo+cell&&d<=hi)add('split',d)
        else if(d>hi&&open>lo+cell)add('join',open)
        else if(d<=hi)side*gap(d)<0&&d-open<90?add('cross',(open+d)/2):(add('join',open),add('split',d))
        open=null
      }
    }
    meetings=[]
    for(const o of out.sort((a,b)=>a.d-b.d)){
      const m=meetings.find(m=>m.kind===o.kind&&hypot(m.d-o.d,m.x-o.x)<60)
      if(m)m.pistes=[...new Set([...m.pistes,...o.pistes])].sort((a,b)=>a-b)
      else meetings.push({...o,d:round(o.d),x:round(o.x)})
    }
    return meetings
  }

  // Where a way parts from another or runs into it: a post beside every piste that comes in, some 30 m before, with a board
  // for each piste that goes on, as they lie from left to right.
  let posts=null
  function signs(){
    if(posts)return posts
    posts=[]
    const X=(q,d)=>at(q,q.cx,d),turn=v=>v<-.3?-1:v>.3?1:0
    // The first spot up the hill from d, beside piste q on side `to` if it can, where a post stands clear of all snow and every lift.
    const post=(q,d,boards,to=1)=>{
      for(const out of [3,8,14])for(let D=d;D>=max(8,d-60);D-=4)for(const s of [to,-to]){
        const m=at(q,q.m,D),k=hypot(1,m),o=s*(q.half+out+.3),x=X(q,D)+o/k,b=D-o*m/k,l=liftGap(x,b)
        if(nearest(x,b).edge<2.4||l.line<8||l.end<16||posts.some(p=>hypot(p.x-x,p.d-b)<12))continue
        posts.push({x,d:b,a:-atan(m)+.12*s,boards});return
      }
    }
    for(const {d,kind,pistes} of junctions()){
      const here=pistes.map(n=>lines[n-1]),on=here.filter(q=>q.to>d+60).sort((a,b)=>X(a,d+60)-X(b,d+60)),arms=[]
      for(const q of here)if(q.from<d-20){
        const u=max(q.from,d-35),arm=arms.find(([p])=>abs(X(p,u)-X(q,u))<(p.half+q.half)*1.25)
        arm?arm.push(q):arms.push([q])
      }
      for(const [q] of arms){
        if(on.every(p=>p===q))continue
        const from=max(q.from,d-40),before=(X(q,d)-X(q,from))/(d-from),to=on.map(p=>turn((X(p,d+60)-X(q,d))/60-before))
        // Two that part by a little are still one to the left and one to the right.
        if(kind!=='join'&&on.length>1&&to.every(v=>v===to[0]))to[0]=-1,to[on.length-1]=1
        post(q,d-28,on.map((p,i)=>({n:p.n,name:p.name,level:p.level,to:to[i]})))
      }
    }
    for(const f of map.finds)if(f.sign){
      const [n,d]=f.sign,q=lines[n-1],to=turn((f.at[1]-X(q,d))/(f.at[0]-d)-at(q,q.m,d))
      post(q,d,[{n:0,name:f.name,level:'',to}],to||1)
    }
    return posts
  }

  // Metres to the nearest lift line, and to its nearest station.
  const lifts=map.lifts.map(l=>({x:l.to[1],d:l.to[0],u:l.from[1]-l.to[1],v:l.from[0]-l.to[0]}))
  function liftGap(x,d){
    let line=1e9,end=1e9
    for(const {x:a,d:b,u,v} of lifts){
      const t=clamp(((x-a)*u+(d-b)*v)/(u*u+v*v))
      line=min(line,hypot(x-a-t*u,d-b-t*v));end=min(end,hypot(x-a,d-b),hypot(x-a-u,d-b-v))
    }
    return {line,end}
  }
  // What the lifts stand on, as solids.js props, and the netting [[x,d],...] that keeps a rider out from under chairs and
  // cabins where they hang low. It is open down the hill, so nobody who does get in is held there; what lies across the
  // hill is a wedge or runs aslant and turns them aside.
  const feet=[],nets=[]
  for(const {kind,from:[d1,x1],to:[d0,x0],towers} of map.lifts){
    const L=hypot(x1-x0,d1-d0),ox=(x1-x0)/L,od=(d1-d0)/L,n=round((d1-d0)/30)
    const x=d=>x0+(x1-x0)*(d-d0)/(d1-d0),tower=(d,r=.95)=>feet.push({kind:'tower',x:x(d),d,r,h:9}),box=(x,d,hx,hz,h,a=0,kind='building')=>feet.push({kind,x,d,hx,hz,a,h})
    // A post every three metres, from metres down the line from `d` and to its right.
    const net=(d,...P)=>nets.push(P.flatMap(([u,l],i)=>{
      const [v,m]=P[i+1]||[u,l],n=ceil(hypot(v-u,m-l)/3)||1
      return Array.from({length:n},(_,k)=>{const U=u+(v-u)*k/n,l1=l+(m-l)*k/n;return [x(d+U*od)+l1*od,d+U*od-l1*ox]})
    }))
    for(const d of towers)tower(d)
    if(kind==='gondola'){
      for(const [d,dir] of [[d0,1],[d1,-1]])box(x(d+dir*6.75*od),d+dir*6.75*od,6.45,11.75,8,Math.atan2(-ox,od))
      net(d0,[18.5,-6.3],[48,-5.4]);net(d0,[18.5,6.3],[48,5.4])
      net(d1,[-18.5,-6.3],[-33,-5.4],[-39,0],[-33,5.4],[-18.5,6.3])
    }else if(kind==='chair'){
      for(const d of [d0,d1])tower(d)
      for(const d of [d0+7.5,d1-7.5])tower(d,.35)
      box(x1+6.9,d1+3.3,1.3,1.3,2.9);feet.push({kind:'person',x:x1+.07,d:d1-4.4,r:.35,h:1.8})
      for(const s of [-1,1])box(x1+10.4,d1-2+2.2*s,3.5,.07,1.05,0,'net')
      net(d0,[-5.5,.2],[-4,-4.6],[26,-4.6]);net(d0,[3,4.6],[26,4.6])
      net(d1,[2,-4.6],[-26,-4.6],[-31,0],[-26,4.6],[-11,4.6])
    }else{
      for(let k=0;k<=n;k++)tower(d0+(d1-d0)*k/n,.42)
      for(const d of [d0,d1])box(x(d)-2.6,d,1.25,1.25,3)
      // The lanes of the queue as one: nobody is to be caught in them.
      box(x1-2.35,d1+4.75,2,1.9,1.05,0,'net')
    }
  }
  const huts=[...land.village,...map.finds.filter(f=>f.kind==='cabin').map(f=>[...f.at,1])],blocks=land.blocks||[],paths=map.finds.flatMap(f=>f.path||[]),views=map.finds.filter(f=>f.kind==='view').map(f=>f.at)
  // Everything that stands on the mountain, planned once: trees thin out and
  // shrink toward the tree line, keep off every piste, lift and hut, and stand
  // wide apart in the glade; rocks lie in the bowls, on the ridge and under the crags.
  const standingJob=stage(function*(){
    prepare()
    const rng=random(map.seed),rocks=[],edge=(x,d)=>nearest(x,d,false).edge
    // Nothing solid beside the side bound: a rider would be held between the two.
    const rim=x=>abs(abs(x)-wide)
    // Index static keep-clear shapes once. Bounds are only a broad phase:
    // each candidate uses the same distance predicate at its edges as before.
    const marks=signs(),town=land.town?.(ground,edge)||{sites:[],paths:[]},above=min(...town.sites.map(h=>h.d))-40
    const zones=new Map(),key=(x,d)=>floor(d/64)*1e4+floor(x/64)
    const add=(xl,xh,dl,dh,test)=>{
      for(let j=floor(dl/64);j<=floor(dh/64);j++)for(let i=floor(xl/64);i<=floor(xh/64);i++){
        const k=j*1e4+i;if(!zones.has(k))zones.set(k,[])
        zones.get(k).push(test)
      }
    }
    const circle=(X,D,r,test)=>add(X-r,X+r,D-r,D+r,test??((x,d)=>hypot(X-x,D-d)<r))
    for(const p of paths){const [d0,x0]=p.from,[d1,x1]=p.to,r=p.half;add(min(x0,x1)-r,max(x0,x1)+r,min(d0,d1)-r,max(d0,d1)+r,(x,d)=>past(p,x,d)<0)}
    for(const [d,x] of views)circle(x,d,9)
    add(lipX-9,lipX+9,lipD-54,lipD+54,(x,d)=>hypot(x-lipX,(d-lipD)/6)<9)
    for(const {x,d} of marks)circle(x,d,4)
    for(const h of town.sites){const r=villageRadius(h)+3.4;circle(h.x,h.d,r,(x,d)=>d>above&&hypot(h.x-x,h.d-d)<r)}
    for(const {a,b,w} of town.paths){const x=(a.x+b.x)*.5,d=(a.d+b.d)*.5,r=w*.5+2;circle(x,d,r,(X,D)=>D>above&&hypot(x-X,d-D)<r)}
    for(const [d,x] of huts)circle(x,d,11)
    for(const b of blocks){const r=max(b.hx,b.hz)+3.5;circle(b.x,b.d,r,(x,d)=>abs(b.d-d)<16&&hypot(b.x-x,b.d-d)<r)}
    // Lift lines need different clearance for trunks and rocks (all below 16 m).
    for(const {x:a,d:b,u,v} of lifts){
      circle(a,b,34);circle(a+u,b+v,34,(x,d)=>hypot(x-a-u,d-b-v)<34)
      add(min(a,a+u)-16,max(a,a+u)+16,min(b,b+v)-16,max(b,b+v)+16,(x,d,r)=>{
        const t=clamp(((x-a)*u+(d-b)*v)/(u*u+v*v));return hypot(x-a-t*u,d-b-t*v)<r
      })
    }
    const blocked=(x,d,r)=>zones.get(key(x,d))?.some(test=>test(x,d,r))
    const homes=[...town.sites,...huts.map(([d,x,scale],i)=>({x,d,scale,y:ground(x,d)-.2,paint:land.paints?.[i*7%land.paints.length]}))]
    // Scattered, but never two trunks within 3 m: a rider always fits through.
    const step=4.9,trees=new Map(),cellOf=v=>floor(v/2.1),close=(X,D)=>{ // squares too small to hold two of them
      const i=cellOf(X),j=cellOf(D)
      for(let v=-2;v<3;v++)for(let u=-2;u<3;u++){const t=trees.get((j+v)*1e4+i+u);if(t&&hypot(t.x-X,t.d-D)<3)return true}
      return false
    }
    let count=0
    for(let d=wood.from;d<length+760;d+=step)for(let x=-wood.wide;x<wood.wide;x+=step){
      if((count++&511)===0)yield
      const a=rng(),b=rng(),c=rng(),e=rng(),X=x+a*step,D=d+b*step
      // Rarer and smaller toward the tree line (1 there, 0 well below it).
      const line=wood.line(X),up=1-smooth(line-260,line+120,D),clump=sin(X/47+D/83)+sin(D/39-X/61+1.3)+.6*sin(X/17+D/23)
      const thick=wood.thick(X,D,clump)
      if(c>thick*(1-up)**1.6)continue
      const piste=edge(X,D);if(piste<3.2||rim(X)<3||close(X,D)||blocked(X,D,9))continue
      const h=(7+e*11)*(1-.55*up)*(piste<9?.85:1)
      trees.set(cellOf(D)*1e4+cellOf(X),{x:X,d:D,h,e:up,k:hash(X,D)})
    }
    for(let i=0;i<stones.tries&&rocks.length<stones.most;i++){
      if((i&127)===0)yield
      const x=(rng()-.5)*2*stones.wide,d=60+rng()*stones.long,q=rng(),r=.7+2.6*rng()**2.2,shape=rng(),axis=rng()*Math.PI,tone=rng()
      const steep=hypot(natural(x+4,d)-natural(x-4,d),natural(x,d+4)-natural(x,d-4))/8
      if(q>stones.chance(steep,d,x))continue
      if(edge(x,d)<4+2*r||rim(x)<6+2*r)continue
      if(blocked(x,d,8+2*r))continue
      if(rocks.some(o=>abs(o.d-d)<9&&abs(o.x-x)<9))continue
      rocks.push({x,d,r,shape,axis,tone})
      // The trees it would stand in give way.
      for(let v=-4;v<5;v++)for(let u=-4;u<5;u++){const k=(cellOf(d)+v)*1e4+cellOf(x)+u,t=trees.get(k);if(t&&hypot(t.x-x,t.d-d)<1.6*r+1.4)trees.delete(k)}
    }
    const poles=[]
    for(const q of lines)for(let d=q.from+18;d<q.to-6;){
      if((count++&127)===0)yield
      const m=at(q,q.m,d),k=hypot(1,m),x=at(q,q.cx,d)
      for(const side of [-1,1]){
        const o=side*(q.half-.38)/k,X=x+o,D=d-o*m
        // Not across a junction: another piste is open there.
        if(nearest(X,D).edge>-.9)poles.push({x:X,d:D,s:side,level:q.level})
      }
      d+=26/k
    }
    for(const s of [-1,1])poles.push({x:lipX+s*(lip+.5),d:lipD-.4,s,level:'red'})
    // The arches over the start and the finish of the timed line, their posts where signage.js arch() puts them.
    const arches=map.finds.filter(f=>f.kind==='line').flatMap(({name,piste,from,to})=>[from,to].map((d,i)=>{
      const q=lines[piste-1],x=at(q,q.cx,d),half=q.half*hypot(1,at(q,q.m,d))
      return {name:(i?'Finish \u00b7 ':'Start \u00b7 ')+name,q,x,d,half,posts:[-1,1].map(s=>({x:x+s*(half+4.1),d}))}
    }))
    return {trees:[...trees.values()],rocks,huts:homes,poles,paths:town.paths,nets,signs:marks,arches,blocks,sea:land.sea,benches:views.map(([d,x])=>({x,d,y:ground(x,d)}))}
  },'Planting the forest…')
  const standing=standingJob.read
  // As colliders (solids.js), sorted down the hill. A chalet and a boulder have
  // the same outline as in scenery.js standing().
  // How dark the forest floor is, 0 to 1: the crowns over each 16 m square, smoothed.
  let crowns=null
  const across=2*ceil((wood.wide+40)/16)
  const crownJob=stage(function*(){
    const raw=new Float32Array(across*4*down),next=new Float32Array(raw.length)
    let n=0
    for(const t of standing().trees){
      if((n++&2047)===0)yield
      raw[floor(t.d/16)*across+floor(t.x/16)+across/2]+=.0042*t.h
    }
    for(let i=across+1;i<raw.length-across-1;i++){
      if((i&2047)===0)yield
      next[i]=min(1,(4*raw[i]+2*(raw[i-1]+raw[i+1]+raw[i-across]+raw[i+across])+raw[i-across-1]+raw[i-across+1]+raw[i+across-1]+raw[i+across+1])/4)
    }
    return crowns=next
  },'Preparing the forest shade…')
  function canopy(x,d){
    if(!crowns)crownJob.read()
    const u=x/16+across/2-.5,v=d/16-.5,i=floor(u),j=floor(v)
    if(i<0||i>across-2||j<0||j>4*down-2)return 0
    const at=k=>crowns[k]+(crowns[k+1]-crowns[k])*(u-i),k=j*across+i
    return at(k)+(at(k+across)-at(k))*(v-j)
  }
  const border=(x,d)=>nearest(x,d).edge
  const ripple=(x,d)=>.61*(sin(.61*x-.43*d)*cos(.24*x+.518*d)+.47*cos(.41*x+.28*d+1)*sin(.57*x-.62*d))
  const heightAt=(x,d,near=null,base=undefined)=>(base??ground(x,d))+(d>4?(.012+.07*smooth(-2,2,near?.edge??border(x,d)))*ripple(x,d):0)
  const solidJob=stage(function*(shape){
    const {trees,rocks,huts,poles,signs,arches,benches}=standing(),out=[]
    let n=0
    for(const t of trees){if((out.length&1023)===0)yield;out.push({kind:'tree',x:t.x,d:t.d,r:.34+.024*t.h,h:t.h})}
    for(const t of trees){
      if((++n&1023)===0)yield
      const l=fallen(t,{border,heightAt})
      if(l)out.push({kind:'log',x:l.x,d:l.d,hx:2.3*l.size,hz:.2*l.size,a:l.a,h:.4*l.size})
    }
    for(const k of rocks){
      const w=.79+.38*k.tone,l=1.03+.51*(1-k.shape),h=-.39-.12*k.r+.8*k.r*(.53+.48*k.shape)
      if(h>.25)out.push({kind:'rock',x:k.x,d:k.d,hx:.85*k.r*w,hz:.85*k.r*l,round:.85*k.r*min(w,l),a:k.axis,h})
      if(k.tone>.54)out.push({kind:'rock',x:k.x-.52*k.r,d:k.d-.87*k.r,r:.6*k.r,h:-.39+.38*k.r})
    }
    for(const h of huts)out.push(h.tag?villageSolid(h,ground):{kind:'building',x:h.x,d:h.d,hx:3.5*h.scale,hz:3.45*h.scale,a:.29,h:6.3*h.scale})
    for(const p of poles)out.push({kind:'pole',x:p.x,d:p.d,r:.06,h:1.96})
    for(const p of signs)out.push({kind:'sign',x:p.x,d:p.d,hx:1.5,hz:.3,a:p.a,h:2.2})
    for(const a of arches)for(const p of a.posts)out.push({kind:'sign',x:p.x,d:p.d,r:.42,h:7})
    for(const b of benches)out.push({kind:'sign',x:b.x,d:b.d,hx:1.05,hz:.25,a:0,h:.9})
    for(const {form,seed,whole,...o} of blocks)out.push(o)
    out.push(...feet)
    for(const run of nets)for(let i=1;i<run.length;i++){
      const [a,b]=run[i-1],[e,f]=run[i]
      out.push({kind:'net',x:(a+e)/2,d:(b+f)/2,hx:hypot(e-a,f-b)/2+.04,hz:.07,a:Math.atan2(f-b,e-a),h:1.86})
    }
    // Stable sort in small downhill bands so a full forest never blocks one
    // frame. Fill in caller order before sorting, just like Array.map(shape).
    const bands=new Map(),solid=[]
    for(let i=0;i<out.length;i++){
      if((i&127)===0)yield
      const o=shape(out[i],i,out),y=ground(o.x,o.d),band=floor(o.d/32)
      if(i<trees.length&&o.x===trees[i].x&&o.d===trees[i].d)Object.defineProperty(trees[i],'terrainY',{value:y})
      o.top=y+o.h
      if(!bands.has(band))bands.set(band,[])
      bands.get(band).push(o)
    }
    for(const k of [...bands.keys()].sort((a,b)=>a-b)){
      const band=bands.get(k);band.sort((a,b)=>a.d-b.d);solid.push(...band);yield
    }
    return solid
  },'Preparing the mountain colliders…')
  const solids=solidJob.read
  function* prepareOpen(shape){
    yield* surveyJob.steps()
    yield* standingJob.steps()
    yield* crownJob.steps()
    if(shape)yield* solidJob.steps(shape)
  }

  // The course: the same object trails.js makeCourse returns, with one
  // difference. center, half, direction and middle answer for the piste the
  // rider is on now (`follow`, called by physics.js every tick), and off the
  // pistes for the fall line under the rider; border(x, d) answers for all of
  // them at once, and the side bound is the mountain's (offpiste.js).
  function openCourse(day=null,shape){
    prepare()
    // The picture and the stone are those of another range (alpine.js): there is no painting of its own.
    const {junctions,signs,...own}=Object.getOwnPropertyDescriptors(map),m={...Object.defineProperties({},own),id:map.range},tuning=settingsFor(map),cond=conditions(map,day,936),seed=map.seed
    m.snow=tuning.powder
    if(cond){
      m.wind=windOf(map).map((v,i)=>i<2?v*cond.wind:v);m.snow+=cond.fresh
      Object.assign(m,{temp:cond.air,weather:cond.look,light:cond.set,snowing:cond.snowing,sky:cond.label,type:cond.sky.type})
    }
    // Clear air shows the whole mountain; the thick air of the narrow pistes hid where they stop being drawn.
    m.light=[...(m.light||lights[m.weather])];m.light[6]*=m.weather===3?.2:.033
    const wind=makeWind(m,seed),s={},exposure=d=>1-smooth(...land.bare,d)
    // What the snow is like: packed on the pistes, scraped hard on the steep ones
    // later in the day, deep and soft beside them, wind crust high up.
    const fresh=cond?clamp(cond.fresh/45)*(1-.4*cond.traffic):0,local={}
    function surface(x,d,out={},near=null,ragged=false){
      const {edge,hard}=near??nearest(x,d),on=1-smooth(-1.3,.5,edge)
      const n=sin(.047*d+1.9)*sin(.19*x+.023*d+.7)+.55*sin(.083*d-.27*x)+(ragged?fray(x,d):0)
      const t=cond?cond.at(clamp(d/length),local):null,wetness=t?t.wet:0,frozen=t?t.refrozen:0
      let ice=on*smooth(1.26-hard*.92,1.5-hard*.92,.6*n+.4)*(cond?.4+1.2*cond.traffic:1)
      if(land.ice)ice=max(ice,land.ice(x,d))
      if(t)ice=max(ice,on*frozen*smooth(-.9,.5,n))*(1-.85*wetness)
      const wet=wetness*(1-ice),patch=smooth(.5,1.05,sin(.071*d+3)*sin(.23*x-.04*d)+.4*sin(.13*d+.31*x))*.35
      const soft=clamp(max(on*max(smooth(-5,-.6,edge)*.45,patch*hard,fresh),(1-on)*(.72+.2*n))+.35*wet)*(1-ice)
      const crust=clamp(max((1-on)*max(exposure(d)*smooth(.5,.9,.5+.5*sin(x*.33-d*.21+2*sin(d*.05)))*.6,frozen*.8),0))*(1-ice)*(1-.6*soft)
      out.ice=ice;out.soft=soft;out.crust=crust;out.wet=wet
      out.grip=1-.4*ice-.1*soft-.05*crust-.06*wet+(cond?.05*on*(1-cond.traffic):0)
      out.glide=1-.4*ice+.75*soft*(on?1:.5)+.3*crust+.5*wet+(cond?.14*cond.cold:0)
      return out
    }
    // The piste under the rider, or `wild`: the fall line through them.
    let on=lines[0],held={x:0,d:0,t:0},wild=null,window=null,wx=1e9,wd=1e9
    const all=shape?solids(shape):null
    const c={
      open:true,map,lines,bare:land.bare,at:{x:0,d:0},place:null,byLift:false,mountain:0,m,tuning,mode:'free',seed,length,grade:.25,width:14,drop:round(-ground(0,length)),
      distance:round(hypot(length,936)),line:2,itinerary:false,sections:[],gates:[],rolls:[],waves:[],trees:[],moguls:null,lane:null,trap:null,wild:false,
      // Its lip throws whoever crosses it (physics.js), whichever piste they came from.
      kicker:{d:lipD,on:()=>abs(c.at.x-lipX)<lip+1.5},layout:null,tow:null,lift:null,
      day:cond,dayKey:cond?cond.key??'':'',exposure,wind,surface,lake:land.ice,heightAt,border,nearest,plan:standing,identity:{shape:'',level:'blue',itinerary:false,from:0,to:length},
      // Its height without the small ripples, for what is drawn from afar and what is built on it.
      terrain:ground,canopy,
      get route(){return on.n-1},get name(){return on.name},get level(){return on.level},get piste(){return wild?null:on},
      center:d=>wild?clamp(wild.x+(d-wild.d)*wild.m,4-wide,wide-4):at(on,on.cx,d),
      direction:d=>atan(wild?wild.m:d<on.from||d>on.to?0:at(on,on.m,d)),
      half:d=>wild?40:on.half*hypot(1,at(on,on.m,d)),
      middle:d=>ground(c.center(d),d),
      // Metres from the middle of the run to the end of the mountain on side s.
      room:(d,s)=>max(2,s<0?c.center(d)+wide:wide-c.center(d)),
      follow(r){
        const {x,d}=r
        c.at.x=x;c.at.d=d
        if(!r.time)on=lines[0]
        // Rattling about in a notch between two rocks is as stuck as standing still, which is all solids.js looks for.
        if(r.down||r.crash||hypot(x-held.x,d-held.d)>4||!(r.time>=held.t)){held.x=x;held.d=d;held.t=r.time}
        else if(r.time-held.t>7&&r.touched>0){r.pinned=true;r.stuck=max(r.stuck||0,3.1);held.t=r.time}
        const best=nearest(x,d),now=min(...on.legs.map(l=>from(l,x,d,s)?.edge??99))
        if(best.q&&best.q!==on&&(best.own<now-2.5||now>2&&best.own<0))on=best.q
        // By a lift or in the village, away from every piste: what they are called instead.
        c.place=best.q?null:d>length+20?'The village':
          (best.edge<0&&map.lifts.find(l=>[l.from,l.to].some(([D,X])=>hypot(x-X,d-D)<60))||map.finds.find(f=>f.at&&hypot(x-f.at[1],d-f.at[0])<30)||map.areas.find(a=>d>a.d[0]&&d<a.d[1]&&x>a.x[0]&&x<a.x[1]))?.name
        c.byLift=map.lifts.some(({board:[D,X]})=>hypot(x-X,d-D)<70)
        if(best.edge>=18||wild&&best.edge>=9||!best.q){
          const g=max(.12,(ground(x,d-3)-ground(x,d+3))/6),side=(ground(x-3,d)-ground(x+3,d))/6,to=clamp(side/g,-.7,.7)
          wild??={m:0};wild.x=x;wild.d=d;wild.m=mix(wild.m,to,.02)
          // Pinned against something: solids.js puts them back on this line, so it moves to one that leads past, on the downhill side if there is one.
          if(r.stuck>2.5){
            const s=sign(to)||1,way=[4,6,8,11,14,-4,-6,-8,-11,-14].map(a=>a*s).find(a=>!window?.some(o=>o.d>d-6&&o.d<d+12&&abs(o.x-x-a)<o.R+1.3))
            if(way){wild.x=x+way;wild.m=0}
          }
        }else wild=null
        if(all&&(abs(x-wx)>16||abs(d-wd)>16)){
          wx=x;wd=d
          let lo=0,hi=all.length;while(lo<hi){const k=lo+hi>>1;if(all[k].d<d-64)lo=k+1;else hi=k}
          window=[]
          for(let i=lo;i<all.length&&all[i].d<d+64;i++)if(abs(all[i].x-x)<64)window.push(all[i])
          window.reach=max(5,...window.map(o=>o.R));window.view=window.filter(o=>o.kind!=='pole'&&o.kind!=='log').map(o=>o.view??={x:o.x,d:o.d,r:o.R,h:o.h});window.view.reach=window.reach
          c.solids=window
        }
      }
    }
    c.follow({x:0,d:0})
    c.obstacles=all // the whole mountain's, sorted by d; `solids` holds only those round the rider
    return c
  }
  Object.defineProperties(map,{junctions:{enumerable:true,get(){prepare();return junctions()}},signs:{enumerable:true,get(){prepare();return signs()}}})
  Object.defineProperties(map,{openCourse:{value:openCourse},prepareOpen:{value:prepareOpen}})
  return {lines,openCourse}
}
