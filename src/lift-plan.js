// Where the chairlift runs on a run: its side of the piste (`side` -1 left,
// 1 right), its extent (`from` the top station to `to` the bottom one, in
// metres down the run) and its towers. Pure and three-free, worked out from
// the course alone (center, half, heightAt, middle, identity.shape, length,
// and the tow and gondola it already carries), never from a table by route:
// a run added later gets a lift that fits it with nothing to fill in.
//
// Every side, top station (on an 8 m grid), five to seven 56 m spans and
// three distances out from the edge is a candidate. Each is checked where
// it would stand: towers on snow, not on a rock wall or off a drop; the
// stations, the queue and the huts on ground flat enough to build on; both
// chair tracks outside the band a rider can reach on every span; clear of
// the start, the finish, the gondola, the summit gondola and the drag lift.
// Of those that fit, the run's shape weighs the choice (a traverse wants
// its uphill side, a couloir its run-out, a lake the dam), then the run's
// own seed, so the lift is not on the same side at the same place on every run.
import {reach} from './trails.js'
const {abs,min,max,hypot,round,sin,floor}=Math
const clamp=(x,a=0,b=1)=>min(b,max(a,x))

// The two chair tracks either side of the tower line (the bullwheel radius),
// and how much each rope hangs mid-span: more on the loaded side going up.
export const radius=2.32,sag={loaded:6.2,slack:4.9}
// Towers 56 m apart, the rope 13.8 m over the snow at each, the chairs
// at least 7.5 m over it between them (raised where a bank comes up).
export const spanLength=56,height=13.8,clearance=7.5
const step=8,outs=[6.7,8.2,9.7,11.2],spans=[6,5,7]
// What the 2.9 lift was everywhere: right, top station 52 m down, six spans, 6.7 m out.
export const legacy={side:1,from:52,spans:6,out:6.7}
// Tower foot: cross slope (rise per metre outward over 5 m), and the
// height range under its 1.65 m plinth. A wall rises steeper than the
// natural bank's 0.5-0.9; a drop falls away. Station and queue ground:
// the plane through it, and how far the snow strays from that plane.
// Where nothing fits (steep valley sides, a cross course snaking under
// rims), the same search again with every limit eased by `eased`.
export const limits={foot:{low:-.45,high:1.15,range:2.8},station:{across:[-.55,1.1],along:.8,res:1.05},queue:{across:[-.75,1.3],res:2.3},rise:4.5},eased=1.3
// The summit gondola's ropes (scenery.js Lift): tower at (-69, 87), end at (51, -7), 2.76 m either side.
const summit={x:-69,d:87,ex:120,ed:-94,gap:2.76}
const plans=new WeakMap()
const hash=(a,b)=>{const v=sin(a*12.9898+b*78.233)*43758.5453;return v-floor(v)}

// A line whose towers somebody else has placed ({from, to, towers}: [d, x] of the bottom and the top wheel and where
// between them a tower may stand): only the heights are worked out. The rope runs level over the loading line and
// comes down to the snow at the top, over a low frame `apron` metres out from either wheel (`stub`); between those the
// chairs clear the snow `H(x, d)`.
export const apron=7.5,loading=2.67,unloading=2.45
export function laidLine({from:[d1,x1],to:[d0,x0],towers},H){
  const nodes=[[d0,unloading],[d0+apron,unloading+.3],...towers.map((d,i)=>[d,i&&i<towers.length-1?8:5.5]),[d1-apron,loading],[d1,loading]].map(([d,h],i,all)=>{
    const x=x0+(x1-x0)*(d-d0)/(d1-d0),end=i<2||i>all.length-3
    return {x,d,y:H(x,i<2?d0:end?d1:d)+h,stub:i===1||i===all.length-2,end,low:i===2||i===all.length-3}
  })
  for(let pass=0;pass<90;pass++){
    let low=0
    for(let i=2;i<nodes.length-1;i++){
      const a=nodes[i-1],b=nodes[i],hang=sag.loaded*((b.d-a.d)/spanLength)**2
      let lack=0,at=.5
      for(let t=.04;t<1;t+=.04)for(const e of [-radius,radius]){
        const d=a.d+(b.d-a.d)*t,room=min(clearance,unloading+.13*max(0,min(d-d0,d1-d)-apron)),v=H(a.x+(b.x-a.x)*t+e,d)+room+hang*t*(1-t)-a.y-(b.y-a.y)*t
        if(v>lack){lack=v;at=t}
      }
      low=max(low,lack)
      // The towers beside a station stay low if the next one can do it: the rope climbs out to them.
      for(const [p,w] of [[a,1-at],[b,at]])if(!p.end)p.y+=lack*max(w,.25)*(p.low&&!a.end&&!b.end?.15:1.1)
    }
    if(low<.02)break
  }
  return {side:-1,laid:true,from:d0,to:d1,nodes}
}

// The plan for a course, cached on it.
export function liftPlan(c){
  if(c.chair)return c.chair
  let p=plans.get(c)
  if(!p){p=plan(c,1)||plan(c,eased)||plan(c,0);plans.set(c,p)}
  return p
}

// `e` eases the limits; 0 is the last resort: the 2.9 line, whatever it meets.
function plan(c,e){
  const q=e||1,{foot:F,station:S,queue:Q}=limits,foot={low:F.low*q,high:F.high*q,range:F.range*q},rise=limits.rise*q
  const station={across:S.across.map(v=>v*q),along:S.along*q,res:S.res*q,name:'steep ground for a station'},queue={across:Q.across.map(v=>v*q),res:Q.res*q,name:'no room for the queue'}
  const L=c.length,H=(x,d)=>c.heightAt(x,d),edge=(s,d)=>c.center(d)+s*c.half(d)
  const off=(x,d)=>abs(x-c.center(d))-c.half(d)
  const memo=new Map(),seen=(k,f)=>{let v=memo.get(k);if(v===undefined){v=f();memo.set(k,v)}return v}
  // The drag lift and the gondola: which side they are on and the stretch they take there.
  const busy=[]
  const tow=c.tow
  if(tow)busy.push({s:Math.sign(tow.at(tow.d1)-c.center(tow.d1))||-1,a:tow.d0-24,b:tow.d1+16,why:'drag lift'})
  const g=c.lift
  if(g?.T&&g?.M)busy.push({s:Math.sign(g.T.x-c.center(g.T.d))||-1,a:min(g.T.d,g.M.d)-30,b:max(g.T.d,g.M.d)+40,why:'gondola'})
  // Below the start arch and its trail board, and clear of the finish area (gantry, chalets, ski school, bench).
  const top=44,bottom=L-60
  const toSummit=(x,d)=>{
    const t=clamp(((x-summit.x)*summit.ex+(d-summit.d)*summit.ed)/(summit.ex**2+summit.ed**2))
    return hypot(summit.x+summit.ex*t-x,summit.d+summit.ed*t-d)-summit.gap
  }
  // A tower at (x, d) on side s: 0 is good, more is worse, and where it
  // cannot stand, what is in the way (as every check here: a string).
  const tower=(s,x,d)=>seen(`t${s}|${d}|${x.toFixed(2)}`,()=>{
    const h=u=>H(x+s*u,d),y=h(0),sl=(h(2.5)-h(-2.5))/5
    const f=[y,h(-1),h(1),H(x,d-1),H(x,d+1)],range=max(...f)-min(...f)
    if(sl>foot.high)return 'a rock wall'
    if(sl<foot.low)return 'a drop'
    if(range>foot.range)return 'broken ground'
    if(toSummit(x,d)<12)return 'the summit gondola'
    return max(0,sl-.95)*6+max(0,-.25-sl)*6+max(0,range-2.2)*2
  })
  // A plane through the ground across (u outward from x) and along (w down the run).
  const flat=(s,x,d,us,ws,lim)=>{
    const P=[]
    for(const u of us)for(const w of ws)P.push([u,w,H(x+s*u,d+w)])
    const n=P.length
    let mu=0,mw=0,my=0
    for(const [u,w,y] of P){mu+=u/n;mw+=w/n;my+=y/n}
    let uu=0,ww=0,uw=0,uy=0,wy=0
    for(const [u,w,y] of P){uu+=(u-mu)**2;ww+=(w-mw)**2;uw+=(u-mu)*(w-mw);uy+=(u-mu)*(y-my);wy+=(w-mw)*(y-my)}
    const det=uu*ww-uw*uw,a=(uy*ww-wy*uw)/det,b=(wy*uu-uy*uw)/det
    let res=0
    for(const [u,w,y] of P)res=max(res,abs(y-my-a*(u-mu)-b*(w-mw)))
    if(a<lim.across[0]||a>lim.across[1]||res>lim.res||abs(b)>(lim.along??9))return lim.name
    return max(0,a-.4)*5+max(0,-.2-a)*3+max(0,res-.6*lim.res)*3
  }
  // The top station and its attendant; the bottom station with the loading
  // gates, both huts, the queue lanes and the walker's path, all on the outside.
  const upper=(s,x,d)=>seen(`u${s}|${d}|${x.toFixed(2)}`,()=>flat(s,x,d,[-3,0,2,4.5],[-4,0,4],station))
  const lower=(s,x,d)=>seen(`l${s}|${d}|${x.toFixed(2)}`,()=>{
    const a=flat(s,x,d,[-3,0,3],[-3,0,3],station),b=typeof a==='string'?a:flat(s,x,d,[2,5,8,11,14],[-8,-2,4],queue)
    return typeof b==='string'?b:a+b
  })
  // What the run's shape asks for, as metres across or down the run.
  const shape=c.identity?.shape||''
  const want=/lake|dam/.test(shape)?'dam':/traverse|sidehill|road|ledge|buttress/.test(shape)?'uphill':/couloir|chute|funnel|gap|serac|avalanche|icefall/.test(shape)?'runout':''
  // The end of the steepest 60 m of the signature (a couloir's run-out
  // starts there), and the head of its flattest (a frozen lake: the dam
  // stands where the flat begins), along the centre line.
  let steep=null,dam=null
  if(want==='runout'||want==='dam'){
    const a=c.identity?.from??110,b=c.identity?.to??L-90,g=u=>(c.middle(u-10)-c.middle(u+10))/20
    let hi=-1,lo=1e9,still=a
    for(let d=a;d<=b-60;d+=10){
      const k=(c.middle(d)-c.middle(d+60))/60
      if(k>hi){hi=k;steep=d+60}
      if(k<lo){lo=k;still=d+30}
    }
    dam=still
    while(dam>a&&g(dam-10)<g(still)+.06)dam-=10
  }
  const higher=(s,d)=>seen(`h${s}|${d}`,()=>H(edge(s,d)+s*8,d)-H(edge(-s,d)-s*8,d))
  // The run's own leaning, the same in every mode: a side and a place. Run
  // seeds step by 123 down a mountain's list (trails.js makeCourse), so
  // the side it leans to alternates from one run to the next.
  const lean=floor(c.seed/123)%2?-1:1,place=hash(c.seed*.317,4.1)
  const target=want==='dam'?dam-60:want==='runout'?steep:top+place*max(0,min(L*.5,1000)-top)

  // The towers of a candidate, pushed out where a straight span cuts the
  // corner of a bend toward the piste, so both tracks stay out of reach
  // (check() measures it again on the line as pushed).
  const short=(s,o,d)=>seen(`n${s}|${o}|${d}`,()=>{
    const a=edge(s,d)+s*o,b=edge(s,d+spanLength)+s*o
    let need=0
    for(let j=0;j<=14;j++){const t=j/14,u=d+spanLength*t;need=max(need,reach+.3-off(a+(b-a)*t-s*radius,u))}
    return need
  })
  function line(s,d0,n,o){
    const nodes=[]
    for(let k=0;k<=n;k++){const d=d0+k*spanLength;nodes.push({d,x:edge(s,d)+s*(o+max(k?short(s,o,d-spanLength):0,k<n?short(s,o,d):0))})}
    return nodes
  }
  // What a candidate costs whatever the ground: its side, its place, its
  // length and how far out it stands. The rest only adds to it (an uphill
  // side takes at most 3 off), so candidates are tried cheapest first.
  const plain=(s,d0,n,o)=>(o-outs[0])*.35+abs(n-6)*.8+(s===lean?0:2.2)+abs(d0-target)/160
  const least=want==='uphill'?-3:0
  // With the towers, the line and what the run's shape wants.
  function cost(s,d0,n,o){
    const d1=d0+n*spanLength,why=[]
    for(const b of busy)if(b.s===s&&d1+12>b.a&&d0-8<b.b)return {fault:'the '+b.why}
    const nodes=line(s,d0,n,o)
    let v=plain(s,d0,n,o)
    for(const p of nodes){const t=tower(s,p.x,p.d);if(typeof t==='string')return {fault:t};v+=t}
    // Pushed out on a bend: a little worse.
    for(const p of nodes)v+=max(0,off(p.x,p.d)-o-1)*.5
    if(want==='uphill'){
      let k=0
      for(const p of nodes)k+=higher(s,p.d)/nodes.length
      v-=3*clamp(k/4,-1,1)
      if(k>.5)why.push('uphill side')
    }else if(want==='runout'&&steep!=null){
      v+=3*clamp((steep-d0)/250)
      if(d0>=steep-20)why.push('along the run-out')
    }else if(want==='dam'&&dam!=null){
      const miss=max(0,d0+15-(dam-30),(dam+60)-(d1-15))
      v+=3*clamp(miss/150)
      if(miss<20)why.push('beside the dam and lake')
    }
    return {s,d0,d1,n,o,nodes,v,why}
  }
  // With them: the stations, the queue and the survey of every span.
  function full(k){
    const u=upper(k.s,k.nodes[0].x,k.d0),l=typeof u==='string'?u:lower(k.s,k.nodes[k.n].x,k.d1)
    if(typeof l==='string'){k.fault=l;return Infinity}
    return check(k)?k.v+u+l:Infinity
  }
  // Why a line cannot stand there (null: it can, it is only worse).
  function fault(s,d0,n,o){
    const k=cost(s,d0,n,o)
    return k.fault||(full(k)<Infinity?null:k.fault)
  }
  // The park keeps the 2.9 lift where it still fits.
  if(c.mode==='park'){
    const k=cost(legacy.side,legacy.from,legacy.spans,legacy.out)
    if(!k.fault&&full(k)<Infinity)return done(k,['park: the 2.9 line'])
  }
  const list=[]
  for(const s of [1,-1])for(const n of spans)for(const o of outs)for(let d0=top;d0+n*spanLength<=bottom;d0+=step){
    // Not where the drag lift or the gondola already stands on that side.
    if(busy.some(b=>b.s===s&&d0+n*spanLength+12>b.a&&d0-8<b.b))continue
    list.push({s,d0,n,o,b:plain(s,d0,n,o)+least})
  }
  list.sort((a,b)=>a.b-b.b||a.s-b.s||a.d0-b.d0||a.n-b.n||a.o-b.o)
  // Best first, and stop once nothing left can beat the best found.
  let best=null,bv=Infinity
  for(const q of list){
    if(q.b>=bv)break
    const k=cost(q.s,q.d0,q.n,q.o)
    if(k.fault||k.v>=bv)continue
    const v=full(k)
    if(v<bv){bv=v;best=k}
  }
  if(best)return done(best,e>1?[...best.why,'steep banks, limits eased']:best.why)
  if(e)return null
  // Nothing fits even so (a made-up course): the 2.9 line, surveyed as ever.
  const k={d0:legacy.from,d1:legacy.from+legacy.spans*spanLength,n:legacy.spans,o:legacy.out,s:legacy.side,nodes:line(1,legacy.from,legacy.spans,legacy.out)}
  check(k,false)
  return done(k,['nothing else fits'])

  // Raise each span until both tracks clear the snow (the old cable()
  // survey); a line whose towers would have to stand much taller is out.
  // `strict` false (the last resort) surveys the line all the same, so it
  // always has its heights, even where a track comes within reach.
  function check(k,strict=true){
    const s=k.s,ys=k.nodes.map(p=>H(p.x,p.d)+height),base=ys.slice()
    for(let i=1;i<k.nodes.length;i++){
      const a=k.nodes[i-1],b=k.nodes[i]
      let up=0
      for(let j=0;j<=28;j++){
        const t=j/28,x=a.x+(b.x-a.x)*t,d=a.d+(b.d-a.d)*t,y=ys[i-1]+(ys[i]-ys[i-1])*t
        for(const e of [-1,1]){
          if(off(x+e*radius,d)<reach){k.fault='the band a rider can reach';if(strict)return false}
          up=max(up,H(x+e*radius,d)+clearance+sag.loaded*t*(1-t)-y)
        }
      }
      ys[i-1]+=up;ys[i]+=up
    }
    k.ys=ys
    k.rise=max(...ys.map((y,i)=>y-base[i]))
    if(k.rise>rise)k.fault='banks above the chairs'
    return k.rise<=rise
  }
  // In words, for the notes: what the shape asked for, and what kept the
  // lift off the run's own side and away from its own place.
  function done(k,why){
    const say=[...why],name=s=>s>0?'right':'left'
    if(e&&!/park/.test(why)){
      if(k.s!==lean){const f=fault(lean,k.d0,k.n,k.o);say.push(`${name(lean)} side ${f?'has '+f+' there':'fits less well there'}`)}
      else say.push(`its own ${name(lean)} side`)
      const t=top+step*round((target-top)/step)
      if(!want&&abs(k.d0-t)>100){const f=fault(k.s,t,6,k.o);say.push(`${f?f:'a worse fit'} at its own place (${t} m)`)}
    }
    return {eased:e!==1,side:k.s,from:k.d0,to:k.d1,spans:k.n,out:k.o,rise:k.rise,
      nodes:k.nodes.map((p,i)=>({x:p.x,d:p.d,y:k.ys[i]})),why:say.join('; ')}
  }
}
