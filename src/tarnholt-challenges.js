// Tarnholt field days: anchors follow fractions of the surveyed named piste, not world coordinates.
import {fieldDays,fieldStations,newFieldState,fieldTick,fieldStatus,villageRound} from './tarnholt-field-days.js'
import {lines} from './open-mountain.js'
const {hypot,abs,max,min}=Math,cap=(v,a,b)=>max(a,min(b,v))
const spec=[
 ['wander-weave','First Tracks','Wanderer',.0015,.030,'slalom','gates','more',[3,4,5],'Thread five alternating pairs of poles. A gate only counts between its poles.'],
 ['cloud-ribbon','Blue Ribbon','Cloudberry',.070,.147,'ribbon','%','more',[68,83,91],'Stay in the centre ribbon, within four metres of the piste centre.'],
 ['storm-trap','Storm Window','Stormcock',.11,.234,'speed','km/h','more',[62,81,96],'Build speed and hold it between the last two markers. Your average there counts.'],
 ['spine-links','Edge to Edge','The Spine',.18,.30,'links','turns','more',[3,5,8],'Link alternating left and right arcs. Hold a clean edge; a skid breaks the arc.'],
 ['raven-flight','Raven Wing','Ravenfall',.124,.231,'air','m','more',[6,11,16],'Pop from the lip in the marked reach. Land cleanly; your longest flight counts.'],
 ['skylark-pace','School Escort','Skylark',.14,.49,'pace','%','more',[52,71,86],'Keep a steady school pace: 22–32 km/h. Score is distance in the band.'],
 ['fox-needles','Shrinking Windows','Foxglove',.07,.24,'needles','points','more',[4,7,9],'Aim through three narrowing pairs. The closer to the centre, the more points.'],
 ['juniper-glade','Larch Margin','Juniper',.410,.429,'clean','%','more',[65,84,95],'Follow the outside tree-line markers. Touch an obstacle or fall and the line is lost.'],
 ['king-regularity','The Thirty Bell','Kingfisher',.21,.39,'regularity','s off','less',[8,3,1],'Reach the finish exactly 30 seconds after pushing off. Early and late count equally.'],
 ['adder-stop','Brake Pocket','Black Adder',.50,.61,'stop','m off','less',[10,4,1.75],'Brake to a standstill inside the finish pocket. Closest to its centre wins.'],
 ['lark-hops','Meadow Skips','Larkfield',.40,.80,'hops','hops','more',[1,2,3],'Make a clean little hop at each of three marked lines. Land all three.'],
 ['duck-village','Last Post','Duckling',.62,.98,'race','s','less',[46,39,33],'Race to the village banner by any line you choose. Both skis and boards welcome.']
]
const extras=new Set(fieldDays.map(s=>s[5]))
const cache=new WeakMap()
function ref(q){
 const n=q.cx.length,step=(q.to-q.from)/(n-1),s=new Float64Array(n)
 for(let i=1;i<n;i++)s[i]=s[i-1]+hypot(step,q.cx[i]-q.cx[i-1])
 const atD=(d,side=0)=>{
   const k=cap((d-q.from)/step,0,n-1),i=min(n-2,Math.floor(k)),m=(q.cx[i+1]-q.cx[i])/step
   return {x:q.cx[i]+(q.cx[i+1]-q.cx[i])*(k-i)+side*hypot(1,m),d,slope:m}
 }
 function at(f,side=0){const a=f*s[n-1];let l=0,h=n-1
   while(l+1<h){const m=l+h>>1;if(s[m]<=a)l=m;else h=m}
   return atD(q.from+(l+(a-s[l])/(s[l+1]-s[l]))*step,side)}
 return {at,atD}
}
export function challengeSites(routes=lines){
 if(cache.has(routes))return cache.get(routes)
 const all=[]
 for(const [id,name,piste,f0,f1,kind,unit,better,thresholds,description] of [...spec,...fieldDays]){
   const q=routes.find(l=>l.name===piste);if(!q)continue
   const road=ref(q),p=(u,o=0)=>road.at(f0+u*(f1-f0),o)
   const put=(arr,half)=>arr.map(([u,side,h])=>({...p(u,side),half:h??half,width:2*(h??half)}))
   let gates=fieldStations(kind,p,q.half)
   if(kind==='slalom')gates=put([[.21,-4],[.39,4],[.57,-4],[.75,4],[.93,-4]],3.6)
   if(kind==='needles')gates=put([[.28,-4,4.6],[.56,3,3.6],[.85,-2,2.8]])
   if(kind==='hops')gates=put([[.25,0],[.50,0],[.76,0]],6)
   if(kind==='speed')gates=put([[.78,0],[1,0]],q.half)
   if(kind==='air')gates=put([[.38,0],[.80,0]],q.half)
   if(kind==='clean')gates=put([[.20,-q.half-4],[.52,-q.half-4],[.85,-q.half-4]],4)
   const start=p(0,kind==='clean'?-q.half-4:q.half*.60),end=p(1,kind==='clean'?-q.half-4:0)
   all.push({id,name,piste,kind,fieldDay:extras.has(kind),description,unit,better,thresholds:[...thresholds],start,end,gates,
     path:d=>road.atD(d,kind==='clean'?-q.half-4:0),half:q.half,...(kind==='messenger'?villageRound(p(1)):{})})
 }
 cache.set(routes,all);return all
}
export function medalFor(s,score){
 if(!Number.isFinite(score))return 'none'
 const cmp=s.better==='less'?(a,b)=>a<=b:(a,b)=>a>=b
 return cmp(score,s.thresholds[2])?'gold':cmp(score,s.thresholds[1])?'silver':cmp(score,s.thresholds[0])?'bronze':'none'
}
const pc=(a,b)=>b>0?100*a/b:0
export function beginChallenge(site,r){
 return {site,result:null,time:r.time,last:{x:r.x,d:r.d,t:r.time},falls:r.falls||0,hits:r.hits||0,
   field:site.fieldDay?newFieldState():null,good:0,travel:0,points:0,gate:0,edge:0,sign:0,arc:0,lastArc:-Infinity,air:null,
   trap:null,speed:0,jumps:new Set()}
}
function finish(a,score,reason=''){
 if(!Number.isFinite(score))reason||='No valid mark'
 return a.result={id:a.site.id,score:reason?null:score,medal:reason?'none':medalFor(a.site,score),reason,
   label:reason||Number(score.toFixed(1))+' '+a.site.unit}
}
export function stepChallenge(a,r,peers){
 if(a.result)return a.result
 const {site:s,last:p}=a,{d,x,time:t}=r
 if(![d,x,t].every(Number.isFinite))return finish(a,null,'Rider position unavailable')
 const dd=d-p.d,dx=x-p.x,dt=t-p.t,ds=hypot(dx,dd),age=t-a.time
 if(dt<0||ds>max(6,dt*75))return finish(a,null,'Rider moved away from the course')
 if(dt<=0)return null
 const mid=s.path((d+p.d)/2),lateral=abs((x+p.x)/2-mid.x)/hypot(1,mid.slope)
 if(s.kind!=='race'&&lateral>s.half+28)return finish(a,null,'Left the challenge line')
 if(!s.fieldDay&&age>300)return finish(a,null,'Attempt timed out')
 if(s.fieldDay){
   const done=fieldTick(a,r,peers,ds,dt);p.x=x;p.d=d;p.t=t
   if(!done)return null
   const mark=finish(a,done.score,done.reason)
   if(!mark.reason&&s.kind==='gentle')mark.label=['','Completed descent','Upright finish','Upright · all checkpoints'][mark.score]
   if(!mark.reason&&s.kind==='messenger'&&a.field.fallen)mark.label=a.field.delivered+' deliveries · fall (silver ceiling)'
   return mark
 }
 if((r.falls||0)>a.falls)return finish(a,null,'Fall · try again')
 if(s.kind==='clean'&&((r.hits||0)>a.hits||r.collision>.01||r.touched>.01))return finish(a,null,'Obstacle contact')
 a.travel+=ds
 if(s.kind==='clean'||s.kind==='ribbon'){if(lateral<=(s.kind==='clean'?4.2:4.0))a.good+=ds}
 if(s.kind==='pace'&&r.speed*3.6>=22&&r.speed*3.6<=32)a.good+=ds
 if(s.kind==='links'){
   const dir=r.contact&&abs(r.edge)>.15&&r.slip<=.35&&abs(r.slew??r.skid)<.35?Math.sign(r.edge):0
   if(a.edge!==dir){a.edge=dir;a.arc=0}
   a.arc+=ds
   if(dir&&a.arc>=2.5&&a.sign!==dir&&d-a.lastArc>=7){a.points++;a.sign=dir;a.lastArc=d}
 }
 const cross=g=>{const u=cap((g.d-p.d)/(dd||1),0,1);return {x:p.x+u*dx,time:p.t+u*dt}}
 while(a.gate<s.gates.length&&s.gates[a.gate].d<=d){
   const g=s.gates[a.gate],c=cross(g),off=abs(c.x-g.x)/hypot(1,g.slope)
   if(g.d>=p.d&&off<=g.half){
     if(s.kind==='slalom')a.points++
     if(s.kind==='needles')a.points+=off<g.half*.45?3:off<g.half*.78?2:1
     if(s.kind==='speed'){if(a.gate===0)a.trap={t:c.time,x:c.x,d:g.d};else if(a.trap&&c.time>a.trap.t)a.speed=3.6*hypot(c.x-a.trap.x,g.d-a.trap.d)/(c.time-a.trap.t)}
   }
   a.gate++
 }
 if((s.kind==='air'||s.kind==='hops')&&!r.contact&&!a.air){
   const inZone=s.kind==='air'?p.d>=s.gates[0].d&&p.d<=s.gates[1].d:true
   const ix=s.kind==='hops'?s.gates.findIndex(g=>abs(p.d-g.d)<9&&abs(p.x-g.x)<g.half*hypot(1,g.slope)+2):-1
   a.air={x:p.x,d:p.d,legal:inZone,ix}
 }
 if(a.air&&r.contact){
   const n=hypot(x-a.air.x,d-a.air.d)
   if(s.kind==='air'&&a.air.legal)a.points=max(a.points,n)
   if(s.kind==='hops'&&n>=1&&a.air.ix>=0)a.jumps.add(a.air.ix)
   a.air=null
 }
 if(s.kind==='stop'){
   if(d>=s.end.d-18&&r.contact&&r.speed<.65)return finish(a,hypot(x-s.end.x,d-s.end.d))
   if(d>s.end.d+18)return finish(a,null,'Passed the stop pocket')
 }else if(d>=s.end.d){
   const c=cross(s.end),off=abs(c.x-s.end.x)/hypot(1,s.end.slope)
   if(off>(s.kind==='race'?29:s.half+5))return finish(a,null,'Missed the finish banner')
   let score
   switch(s.kind){
    case 'clean':case 'ribbon':case 'pace':score=pc(a.good,a.travel);break
    case 'regularity':score=abs(c.time-a.time-30);break
    case 'race':score=c.time-a.time;break
    case 'hops':score=a.jumps.size;break
    case 'speed':score=a.speed;break
    default:score=a.points
   }
   return finish(a,score)
 }
 p.x=x;p.d=d;p.t=t
 return null
}
export function challengeStatus(a){
 if(!a)return ''
 if(a.result)return a.result.label
 const s=a.site
 if(s.fieldDay)return fieldStatus(a)
 switch(s.kind){
   case 'race':case 'regularity':return (a.last.t-a.time).toFixed(1)+' s'
   case 'pace':case 'clean':case 'ribbon':return Math.round(pc(a.good,a.travel))+'% on target'
   case 'air':return a.points.toFixed(1)+' m best'
   case 'stop':return Math.max(0,Math.round(s.end.d-a.last.d))+' m to pocket'
   case 'speed':return a.trap?'Inside speed trap':'Build speed'
   case 'hops':return a.jumps.size+' / 3 hops'
   default:return a.points+' '+s.unit
 }
}
