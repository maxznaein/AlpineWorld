// Who goes where on the open mountain. Every group takes a lift, skis down piste after piste of its own level, chooses at the
// junctions, rests, has a drink at a hut, queues and goes up again, all day long and wherever the rider is.
// Each piste is a straight `way`, one after the other along one long line: there people keep the rules of every other run
// (folk.js), and where() says what place on the mountain that is. All of it is read from the list of the mountain (course.map). Pure and three-free.
import {clamp,mix,random} from './trails.js'
import {wait} from './lift-plan.js'
const {hypot,min,max,floor,ceil,abs}=Math
const STEP=2,APART=250,GATE=40 // so long is the queue before a lift's gate

// A line of points [x,d] as a way: a point every STEP metres along it and the way it runs there; `half` its half width at either end.
function way(points,half,more){
  const at=[0];for(let i=1;i<points.length;i++)at.push(at[i-1]+hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]))
  const len=at.at(-1),n=ceil(len/STEP)+1,step=len/(n-1),[x,d,u,v]=[0,0,0,0].map(()=>new Float64Array(n))
  for(let i=0,j=1;i<n;i++){
    while(j<at.length-1&&at[j]<i*step)j++
    const k=clamp((i*step-at[j-1])/(at[j]-at[j-1]));x[i]=mix(points[j-1][0],points[j][0],k);d[i]=mix(points[j-1][1],points[j][1],k)
  }
  for(let i=0;i<n;i++){const a=max(0,i-1),b=min(n-1,i+1),l=hypot(x[b]-x[a],d[b]-d[a]);u[i]=(x[b]-x[a])/l;v[i]=(d[b]-d[a])/l}
  return {len,n,step,x,d,u,v,at,half,s0:0,...more}
}
// The point s metres along a way, and the direction (u across, v down the hill) it runs there; straight on past either end.
function on(w,s,out={}){
  const f=clamp(s/w.step,0,w.n-1.001),i=floor(f),k=f-i,u=mix(w.u[i],w.u[i+1],k),v=mix(w.v[i],w.v[i+1],k),l=Math.sqrt(u*u+v*v),past=s-clamp(s,0,w.len)
  out.u=u/l;out.v=v/l;out.x=mix(w.x[i],w.x[i+1],k)+past*out.u;out.d=mix(w.d[i],w.d[i+1],k)+past*out.v
  return out
}
// How many trees stand in a way.
function blocked(w){
  const all=new Set(),cell=(v,k)=>floor((v+2.2*k)/8)
  for(let i=0;i<w.n;i++){
    const x=w.x[i],d=w.d[i]
    for(let v=cell(d,-1);v<=cell(d,1);v++)for(let u=cell(x,-1);u<=cell(x,1);u++)for(const t of map.wood.get(v*999+u)||[])if(hypot(t.x-x,t.d-d)<2.2)all.add(t)
  }
  return all.size
}
const wide=(w,s)=>w.line?mix(...w.half,clamp((s-GATE)/6)):mix(w.half[0],w.half[1],clamp(s/w.len))
// From one place to another in one curve that leaves and arrives the way each of them runs.
function bend(a,b,half){
  const L=.4*hypot(b.x-a.x,b.d-a.d),p=[[a.x,a.d],[a.x+L*a.u,a.d+L*a.v],[b.x-L*b.u,b.d-L*b.v],[b.x,b.d]]
  return way(Array.from({length:25},(_,i)=>{const t=i/24,q=1-t,k=[q*q*q,3*q*q*t,3*q*t*t,t*t*t];return [0,1].map(j=>p.reduce((s,o,m)=>s+k[m]*o[j],0))}),half)
}
// Off from a place on a way straight to another: from a hut, which they stood looking at.
const away=(w,s,b)=>{const a=on(w,s);return Object.assign(a,toward(a,b))}
const toward=(a,b)=>{const l=hypot(b.x-a.x,b.d-a.d);return {u:(b.x-a.x)/l,v:(b.d-a.d)/l}}
// Somebody on leg `l`, s along the line: on the curve that brought them there, before it on the way they came from, or on the way itself.
export function where(l,s,out){
  const k=l.link,q=k&&s-l.join+k.len
  return k&&s<l.join?q<0&&k.a?on(k.a,k.sa+q,out):on(k,q,out):on(l.way,s-l.way.s0,out)
}

// ---- the map ----
let map=null
const maps=new Map(),use=c=>map=maps.get(c.map)||read(c.map,c.lines)
function read(list,lines){
  const ways=lines.map(q=>way(Array.from(q.cx,(x,i)=>[x,min(q.to,q.from+2*i)]),[q.half,q.half],{q}))
  const along=(w,d)=>{const f=clamp((d-w.q.from)/2,0,w.at.length-1.001),i=floor(f);return mix(w.at[i],w.at[i+1],f-i)}
  // Where one can go over from piste a to b: at the junctions, and wherever b begins beside a.
  const turns=[],turn=(a,b,d)=>{
    const da=clamp(d,a.q.from,a.q.to),db=clamp(d,b.q.from,b.q.to),sa=along(a,da),sb=along(b,db),p=on(a,sa),q=on(b,sb)
    if(a!==b&&sa>70&&b.len-sb>150&&hypot(p.x-q.x,p.d-q.d)<70&&!turns.some(t=>t.a===a&&t.b===b&&abs(t.sa-sa)<120))turns.push({a,b,sa,sb})
  }
  for(const j of list.junctions)for(const a of ways)for(const b of ways)if(j.pistes.includes(a.q.n)&&j.pistes.includes(b.q.n))turn(a,b,j.d)
  for(const b of ways)for(const a of ways)turn(a,b,b.q.from)
  turns.sort((a,b)=>a.sa-b.sa)
  // Each lift: the queue before it, coming from where its pistes end, and the pistes one can start on at its top.
  const lifts=list.lifts.map(l=>{
    const base={x:l.board[1],d:l.board[0]},top={x:l.leave[1],d:l.leave[0]},ends=ways.filter(w=>w.q.lift===l.id).map(w=>on(w,w.len))
    const from={x:ends.reduce((s,p)=>s+p.x,0)/ends.length,d:ends.reduce((s,p)=>s+p.d,0)/ends.length},{u,v}=toward(from,base)
    // From the gate along the lane, as a rider goes (open-lifts.js trip()), to where the next chair or bar is taken; for a cabin to the foot of the steps.
    const [d1,x1]=l.from,[d0,x0]=l.to,lane=l.kind==='gondola'?[[base.x-15.2,base.d]]:l.kind==='chair'?[[x1+17.5,d1-wait.d-.2],[x1+wait.x,d1-wait.d]]:[[x1+7,d1-2.9],[x1+(x1-x0)*3.4/(d0-d1)+1.42,d1-3.4]]
    const line=way([[base.x-GATE*u,base.d-GATE*v],[base.x,base.d],...lane],[3,1.2],{line:true})
    const starts=ways.map(b=>({b,sb:along(b,max(b.q.from,top.d))})).filter(({b,sb})=>{const p=on(b,sb);return b.len-sb>150&&hypot(p.x-top.x,p.d-top.d)<100})
    return {id:l.id,kind:l.kind,top,line,starts,ride:hypot(base.x-top.x,base.d-top.d)/({gondola:8,chair:6}[l.kind]||4)}
  })
  const out={ways,turns,lifts,along};maps.set(list,out);return out
}
// The huts beside each piste: people stand before the wall that looks toward it.
function bars(huts){
  const {ways}=map,all=new Map()
  for(const w of ways){
    const near=huts.map(h=>{
      let s=0,far=1e9;for(let i=0;i<w.n;i+=3){const l=hypot(w.x[i]-h.x,w.d[i]-h.d);if(l<far){far=l;s=i*w.step}}
      return {h,s,far}
    }).filter(o=>o.far<125).sort((a,b)=>a.far-b.far).slice(0,4)
    w.bars=near.map(({h,s})=>{
      const p=on(w,s),side=(p.x-h.x)*Math.sin(.29)-(p.d-h.d)*Math.cos(.29)<0?-1:1,u=-side*Math.sin(.29),v=side*Math.cos(.29) // as chalet() turns them (scenery.js)
      if(!all.has(h.d+'/'+h.x+side))all.set(h.d+'/'+h.x+side,way([[h.x-16*u,h.d-16*v],[h.x-4.4*h.scale*u,h.d-4.4*h.scale*v]],[7,7],{bar:true}))
      return {s,w:all.get(h.d+'/'+h.x+side)}
    })
  }
  return [...all.values()]
}

// The mountain as the people's rules know a run: x from the middle of a way, d along the line of all of them.
export function flatten(c){
  use(c)
  // The trees by squares of 8 m, to find a way between them.
  const wood=map.wood=new Map()
  for(const t of c.plan().trees){const k=floor(t.d/8)*999+floor(t.x/8);wood.get(k)?.push(t)??wood.set(k,[t])}
  const {ways,lifts}=map,all=[...ways,...lifts.map(l=>l.line),...bars(c.plan().huts)],p={}
  let s=0;for(const w of all){w.s0=s;s+=w.len+APART}
  const at=s=>all.find(w=>s<w.s0+w.len+APART/2)||all.at(-1)
  return {map,m:c.m,mode:c.mode,length:Infinity,out:s,rolls:[],on:null,at,
    center:()=>0,direction:()=>0,
    half(s){const l=this.on,k=l?.link,w=l?.way??at(s);return k&&s<l.join?wide(k,s-l.join+k.len):wide(w,s-w.s0)},
    heightAt(x,s){const w=at(s);on(w,s-w.s0,p);return c.terrain(p.x+x*p.v,p.d-x*p.u)},
    // Whether the edge of the way is in the middle of another piste there.
    shared(s,side){const w=at(s),x=.9*side*wide(w,s-w.s0);on(w,s-w.s0,p);return c.nearest(p.x+x*p.v,p.d-x*p.u).next<3},
    metres:level=>ways.reduce((s,w)=>s+(w.q.level===level?w.len:0),0)}
}
// The rider on the way they are on, or null: the same person as `r`, in the people's own metres.
const self={}
export function seated(c,r){
  const w=r&&use(c).ways.find(w=>w.q===c.nearest(r.x,r.d).q)
  if(!w)return null
  let i=0,far=1e9
  for(let k=floor((r.d-20-w.q.from)/STEP);k<w.n&&w.d[max(k,0)]<r.d+20;k++)if(k>=0){const l=(w.x[k]-r.x)**2+(w.d[k]-r.d)**2;if(l<far){far=l;i=k}}
  if(far>30*30)return null
  const u=w.u[i],v=w.v[i],x=r.x-w.x[i],d=r.d-w.d[i]
  return Object.assign(self,{x:x*v-d*u,d:w.s0+i*w.step+x*u+d*v,yaw:r.yaw-Math.atan2(u,v),speed:r.speed,down:r.down,crash:r.crash,ended:r.ended})
}

// ---- the day ----
// How gladly each of them takes a green, blue, red or black piste.
const ranks=['green','blue','red','black'],taste={green:[8,1,0,0],blue:[2,6,1,0],red:[1,2,6,2],black:[.5,1,3,9]}
const home={green:['drag','drag','larch'],blue:['gondola','larch','crest','drag'],red:['crest','larch','gondola'],black:['larch','crest','gondola']}
// How many seconds after the last group the next goes through the gate with so many people waiting: there is mostly a queue, and never a very long one.
// shortcut: by their own clock, not by the chairs; when those stand (part G2) their times go here.
// No faster than there is `room` for so many: a chair for three every six seconds, a button every five.
const pace=(waiting,need)=>max(4,need,25-waiting),room={gondola:0,chair:2.1,button:5.1}
export const LANE=9 // seconds from the gate to where a chair or bar is taken
// `groups` in the order of the plan, each with its `level`; takes(a, leg) is how long somebody needs for it, unseen(s, side) whether nobody
// should stand there. Worked out as far as somebody asks (more), in the order in which it happens: the same on every device.
const off={kind:'gone',edge:.32,ride:0,last:0,cycle:9,file:true} // as they come off a lift
export function dayOut(groups,flat,{takes,unseen,seed}){
  map=flat.map
  const {ways,turns}=map,lifts=map.lifts.map(l=>({...l,free:0,last:-1e9,queue:[],loads:[]})),rng=random(seed),busy=new Map(),skied=new Map(ways.map(w=>[w,1])),events=[],scratch={}
  // Nobody makes for a lift with a long queue if there is another way down.
  let today=0
  const long=w=>lifts.find(l=>l.id===w.q.lift)?.queue.reduce((s,q)=>s+(q.t>today?q.n:0),0)||0
  const like=(g,w)=>1/(1+(long(w)/20)**3)*(taste[g.level][ranks.indexOf(w.q.level)]+1e-3)*(w.len*min(1,w.len/600)/skied.get(w))**4 // and where few have been, for its length: a short link is not a run of its own
  const pick=(list,weigh)=>{let r=rng()*list.reduce((s,o)=>s+weigh(o),0);return list.find(o=>(r-=weigh(o))<=0)||list.at(-1)}
  // Nobody stands where somebody else does then. A place is a stretch of one side of a way in one of its rows.
  const taken=(key,lo,hi,t0,t1)=>busy.get(key)?.some(b=>b[0]<hi&&b[1]>lo&&b[2]<t1&&b[3]>t0)
  const take=(key,...b)=>{const all=busy.get(key);if(all){while(all.length&&all[0][3]<b[2]-900)all.shift();all.push(b)}else busy.set(key,[b])}
  const find=(g,w,want,reach,most,t,rest)=>{
    const a=g[0],long=max(...g.map(b=>b.back))+1.3,rows=a.school?[[0,1]]:[[0],[1]],key=ways.indexOf(w)*4+(a.side>0?2:0)
    for(let q=0;q<=reach;q+=3)for(const s of q?[1,-1]:[1])for(const row of rows){
      const d=want+s*q,t0=t+(d-want)/a.v-20,t1=t0+rest+60
      if(d<long+8||d>most||row.some(k=>taken(key+k,d-long,d+1.3,t0,t1))||unseen(w.s0+d,a.side))continue
      for(const k of row)take(key+k,d-long,d+1.3,t0,t1)
      return {d,edge:row[0]?.87:1}
    }
  }
  // From the top of `lift` at time t down to the last stop before a queue.
  function descend(g,lift,start){
    today=start
    const a=g[0],slowest=g.at(-1),legs=[],long=max(a.clumsy<0?0:11,a.rest)
    let {b:w,sb}=pick(lift.starts,o=>like(g,o.b)),at=0,s,from,join,link
    // Over to s metres down way `to`, or as much further on as a gentle curve between the trees needs.
    const move=(p,to,at,half,more)=>{
      let least=1e9
      for(const far of [0,20,45,80,120,170]){
        const at1=min(at+far,max(at,to.len-60)),l=bend(p,on(to,at1),[half,wide(to,at1)]),bad=blocked(l)+(l.u.every((u,i)=>!i||u*l.u[i-1]+l.v[i]*l.v[i-1]>.995)?0:20) // 20 m round
        if(bad<least){least=bad;link=l;s=at1}
        if(!bad)break
      }
      Object.assign(link,more);w=to;join=w.s0+s;from=join-link.len
    }
    const over=(p,to,at)=>move(on(w,p),to,at,wide(w,p),{a:w,sa:p})
    const go=(d,rest,more={})=>{
      const ride=w.s0+d-from,wait=g.length>1&&!a.school&&ride>60&&!more.kind&&rng()<.4?min(8,.3*ride/slowest.v):0,leg={from,ride,at,wait,edge:.93,way:w,link,join,...more}
      leg.last=takes(slowest,leg);leg.cycle=leg.last+rest;at+=leg.cycle;legs.push(leg);from+=ride;link=null
    }
    const top=min(sb+max(40,1.2*hypot(on(w,sb).x-lift.top.x,on(w,sb).d-lift.top.d)),w.len-100)
    move({...lift.top,...toward(lift.top,on(w,top))},w,top,3)
    let bar=a.pose==='ski'&&!a.school&&!a.fast&&!a.sled&&rng()<.6
    for(;;){
      // The first junction ahead where they turn off, if any; whoever stays to the end takes the lift there.
      const w0=w,next=turns.find(t=>t.a===w&&t.sa>s+60&&rng()*(like(g,t.b)+(w.len-t.sa>150?like(g,w):1e-9+like(g,w)*(t.b.len>600?1:3)))<like(g,t.b))
      const last=next?next.sa-14:w.len-34,huts=bar?w.bars.filter(o=>o.s>s+45&&o.s<=last+40):[],hut=huts[floor(rng()*huts.length*1.3)]
      skied.set(w,skied.get(w)+(next?next.sa:w.len)-s)
      const until=hut?min(hut.s-30,last):last
      for(let want=s+a.ride*(.5+.8*rng());want<until-45;want=max(want,from-w.s0)+a.ride*(.75+.5*rng())){
        const rest=long*(.8+.7*rng()),p=find(g,w,want,40,until-45,start+at+(w.s0+want-from)/a.v,rest)
        if(p&&w.s0+p.d>from+25)go(p.d,rest,{edge:p.edge})
      }
      if(hut){
        // A drink, side by side with others who have one.
        const t=start+at+(w.s0+until-from)/a.v,time=120+120*rng(),key='bar'+hut.w.s0,p=max(until,from-w.s0+30),seat=!blocked(bend(on(w,p),on(hut.w,2),[1,1]))?[0,.36,-.36,.72,-.72].find(e=>!taken(key,e,e+.1,t-30,t+time+90)):null
        bar=false
        if(seat!=null){
          take(key,seat,seat+.1,t-30,t+time+90)
          go(p,3,{kind:'choice'});over(p,hut.w,2);go(hut.w.len-1,time,{kind:'hut',edge:seat*a.side,file:true,slow:max(1,a.v/4)})
          // Back to the piste, or on foot from there to the lift.
          if(!next&&w0.len-hut.s<90)break
          const back=min(hut.s+45,w0.len-60)
          move(away(w,w.len,on(w0,back)),w0,back,7)
          if(next){const p=max(last,s+20);go(p,6+5*rng(),{kind:'choice'});over(p,next.b,next.sb+25);continue}
          go(max(last,s+20),4,{kind:'choice'});break
        }
      }
      const rest=8+7*rng(),p=find(g,w,last,120,last,start+at+(w.s0+last-from)/a.v,rest)??{d:last,edge:.93}
      go(max(p.d,from-w.s0+5),rest,{edge:p.edge,kind:'choice'})
      if(!next)break
      over(legs.at(-1).from+legs.at(-1).ride-w.s0,next.b,next.sb+25)
    }
    const trip={start,legs,n:g.trips.length*64,was:off}
    g.trips.push(trip)
    // The lift of the piste they are on; from a hut the nearest one.
    const here=on(w,w.len,scratch),to=w.q?lifts.find(l=>l.id===w.q.lift):lifts.reduce((m,l)=>hypot(on(l.line,0).x-here.x,on(l.line,0).d-here.d)<hypot(on(m.line,0).x-here.x,on(m.line,0).d-here.d)?l:m)
    events.push({t:start+at,g,run:()=>queue(g,to,trip,w,from-w.s0,at)})
  }
  // Behind those who wait there, a place forward whenever some before them go through the gate, and up.
  function queue(g,lift,trip,w,s,at){
    // One group after the other, not side by side.
    const hold=max(0,lift.last+5-trip.start-at);trip.legs.at(-1).cycle+=hold;at+=hold;lift.last=trip.start+at
    const a=g[0],slowest=g.at(-1),{line}=lift,end=line.s0+GATE,long=max(...g.map(b=>b.back))+2.2,slow=a.v/1.1
    const link=bend(w.bar?away(w,s,on(line,6)):on(w,s),on(line,6),[wide(w,s),3]),add=(from,ride,until,more)=>{
      const leg={from,ride,at,wait:0,edge,way:line,kind:'line',file:true,link,join:line.s0+6,...more};leg.last=takes(slowest,leg);leg.cycle=max(leg.last+.1,until-trip.start-at);at+=leg.cycle;trip.legs.push(leg)
    }
    if(!w.bar)Object.assign(link,{a:w,sa:s})
    const from=line.s0+6-link.len,come=trip.start+at+(end-from)/4,ahead=lift.queue=lift.queue.filter(q=>q.t>come-8),files=[.24,.76].map(edge=>ahead.filter(q=>q.side===a.side&&q.edge===edge)),deep=f=>f.reduce((s,q)=>s+q.long,0)
    const mine=deep(files[1])<deep(files[0])?files[1]:files[0],edge=mine===files[1]?.76:.24 // four files, the shorter one on their side
    const go=lift.free=max(come+3,lift.free+pace(ahead.reduce((s,q)=>s+q.n,0),g.length*room[lift.kind]))
    let to=end-1-deep(mine)
    ahead.push({t:go,side:a.side,edge,long,n:g.length})
    // Where the queue reaches back past where they are, they move up only once its end has gone by.
    let now=max(from+1,to)
    add(from,now-from,(mine[0]?.t??go-1)+1,{slow:max(a.v/4,8*a.v/(now-from))}) // 8 s at least, to get in line
    mine.forEach((q,i)=>{to+=q.long;const ride=max(.1,to-now);add(now,ride,(mine[i+1]?.t??go-1)+1,{slow,step:true});now+=ride})
    // Through the gate and up the lane, in the same time for everyone; there they wait for the next chair (open-lifts.js), and are gone with it.
    const lane=end+line.len-GATE-now
    add(now,lane,go+20+lift.ride,{kind:'gone',slow:LANE*a.v/lane,lift:lift.id,abreast:lift.kind==='chair',uphill:lift.kind!=='gondola'})
    const up=trip.legs.at(-1);lift.loads.push({t:trip.start+up.at+up.last,g})
    events.push({t:trip.start+at,g,run:()=>descend(g,lift,trip.start+at)})
  }
  groups.forEach((g,i)=>{
    // Where they begin: at Tarnholt as listed, elsewhere at any lift with a piste of theirs at its top.
    const own=lifts.filter(l=>l.starts.some(o=>o.b.q.level===g.level)),lift=lifts.find(l=>l.id===home[g.level][i%home[g.level].length])||own[i%own.length]||lifts[0],t=-900+1440*(i*.618%1)
    g.trips=[];for(const a of g)a.trips=g.trips
    events.push({t,g,run:()=>descend(g,lift,t)})
  })
  let known=-Infinity
  return {loads:Object.fromEntries(lifts.map(l=>[l.id,l.loads])),more(T){
    map=flat.map
    while(T+2>known){
      let k=0;for(let i=1;i<events.length;i++)if(events[i].t<events[k].t)k=i
      known=events[k].t
      if(known<=T+2)events.splice(k,1)[0].run()
    }
  }}
}
