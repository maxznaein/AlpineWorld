// Tarnholt's second field card. Surveyed anchors are in piste fractions, not world positions.
// The rider and any companions are read-only. No remote scores or room identifiers are accepted.
export const fieldDays=[
 ['village-slalom','Village Slalom','Duckling',.057,.608,'village','gates','more',[12,17,20],'Weave through twenty village pennants. Twelve opens bronze; the final pairs tighten.'],
 ['powder-explorer','Powder Explorer','Juniper',.733,.949,'powder','finds','more',[3,6,10],'Look for ten amber survey stakes just off the groomed snow. Brush close to discover each one.'],
 ['perfect-parking','Perfect Parking','Skylark',.015,.48,'parking','stops','more',[2,4,5],'Brake to a standstill inside the four corners of each bay, then push off again.'],
 ['airborne-alpine','Airborne Alpine','Larkfield',.014,.385,'landings','jumps','more',[1,3,5],'Make five separate clean landings anywhere before the finish. Give each jump room; distance and tricks do not matter.'],
 ['scenic-route','Scenic Route','The Spine',.400,.765,'scenic','views','more',[2,4,6],'Pause at the six lookout plaques. Stay under walking pace for a moment to stamp the view.'],
 ['carving-master','Carving Master','Stormcock',.40,.94,'carving','turns','more',[5,10,20],'Link twenty clean alternating arcs. A skid, fall or loss of contact breaks the chain; your longest chain counts.'],
 ['mountain-messenger','Mountain Messenger','Duckling',.98,1,'messenger','deliveries','more',[1,2,3],'Collect three parcels from the west village’s amber counters. Cross the meadow and deliver one at each blue post in the east hamlet.'],
 ['snowflake-chase','Snowflake Chase','Foxglove',.38,.90,'flakes','flakes','more',[10,20,30],'Follow thirty snowflake trail badges down the descent. Brush the centre of each badge to collect it.'],
 ['gentle-giant','Gentle Giant','Skylark',.51,.97,'gentle','grade','more',[1,2,3],'Finish for bronze, stay upright for silver, and also thread every green checkpoint for gold. Take your time.'],
 ['tarnholt-together','Tarnholt Together','The Spine',.027,.161,'crew','jobs','more',[1,3,5],'Invite a friend. At each pair, take opposite lanes together: survey, sweep, inspect, deliver and close. Slow at survey; stop at inspection.']
]
const marker=(p,t,side,half)=>({...p(t,side),half,width:2*half})
export function fieldStations(kind,p,half){
 const line=(n,fn)=>Array.from({length:n},(_,i)=>{const [side,w]=fn(i);return marker(p,(i+1)/(n+1),side,w)})
 switch(kind){
 case 'village':return line(20,i=>[(i%2?1:-1)*(3+i*.1),5-i*.09])
 case 'powder':return line(10,i=>[(i<5?-1:1)*(half+1+(i%3)),4.8])
 case 'parking':return line(5,i=>[i%2?4:-3,4.7])
 case 'scenic':return line(6,i=>[(i%2?-1:1)*half*.62,5])
 case 'messenger':return line(6,i=>[(i%2?1:-1)*5,5])
 case 'flakes':return line(30,i=>[5.8*Math.sin(i*.78),3.3])
 case 'gentle':return line(5,i=>[i%2?3:-3,7.2])
 case 'crew':return line(5,()=>[0,9])
 default:return []
 }
}
export function newFieldState(){return {dwell:0,parcels:0,delivered:0,lastLanding:-Infinity,
 active:0,points:0,chain:0,turn:0,sign:0,arc:0,lastArc:-Infinity,air:null}}
const jobs=['Survey stakes','Patrol sweep','Stop inspection','Supply delivery','Closing sweep']
export function fieldStatus(a){
 const g=a.field,s=a.site
 if(s.kind==='messenger')return g.delivered+' / 3 delivered · '+(g.active<3?'pick up at amber counters':g.parcels+' left for east hamlet')
 if(s.kind==='gentle')return g.points+' / 5 checkpoints · '+(g.fallen?'finish for bronze':'still upright')
 if(s.kind==='crew')return g.points+' / 5 jobs · '+(jobs[g.active]||'finish')+' · opposite lanes with a friend'
 if(s.kind==='carving')return g.chain+' in a row · best '+g.points
 return g.points+' / '+s.thresholds[2]+' '+s.unit
}
export function fieldTick(a,r,peers,ds,dt){
 const s=a.site,g=a.field,p=a.last,k=s.kind
 const falls=r.falls||0,newFall=falls>(g.lastFalls??a.falls);g.lastFalls=falls;g.fallen||=falls>a.falls
 if(k==='carving'){
   const bad=newFall||!r.contact||r.crash||r.slip>.38||Math.abs(r.slew??r.skid)>.36
   const dir=bad?0:Math.abs(r.edge)>.15?Math.sign(r.edge):0
   if(bad){g.chain=g.sign=0}
   if(dir!==g.turn){g.turn=dir;g.arc=0}
   g.arc+=ds
   if(dir&&g.arc>=2.5&&dir!==g.sign&&r.d-g.lastArc>7){g.chain++;g.points=Math.max(g.points,g.chain);g.sign=dir;g.lastArc=r.d}
 }else if(k==='landings'){
   if(!r.contact&&!g.air&&!r.crash)g.air={d:p.d,x:p.x,falls:r.falls||0,t:p.t,intent:r.jump>.1}
   if(g.air&&!r.contact&&(r.jump>.12||r.air>.14))g.air.intent=true
   if(g.air&&r.contact){
     if(g.air.intent&&!r.crash&&(r.falls||0)===g.air.falls&&r.time-g.air.t>.12&&Math.hypot(r.x-g.air.x,r.d-g.air.d)>1&&r.d-g.lastLanding>=7){g.points++;g.lastLanding=r.d}
     g.air=null
   }
 }
 // Stations get one chance each, in order. The pocket tests need a footprint,
 // not a single crossing sample; stepping back into a used one never scores twice.
 while(g.active<s.gates.length){
   const i=g.active,q=s.gates[i]
   const atLine=(r.d>p.d&&p.d<=q.d&&r.d>=q.d)
   const f=atLine?(q.d-p.d)/(r.d-p.d):0
   const off=atLine?(p.x+(r.x-p.x)*f-q.x)/Math.hypot(1,q.slope):Infinity
   const z=r.d-q.d,lat=(r.x-q.x-z*q.slope)/Math.hypot(1,q.slope)
   const pocket=Math.abs(z)<=4.5&&Math.abs(lat)<=q.half
   let ok=false
   if(k==='parking')ok=pocket&&r.contact&&!r.crash&&r.speed<.65
   else if(k==='scenic'){g.dwell=pocket&&r.contact&&r.speed<2?g.dwell+dt:0;ok=g.dwell>=.45}
   else if(k==='crew'){
     const lane=Math.sign(lat)
     const partner=peers?.some(h=>{const hd=h.d-q.d,ho=(h.x-q.x-hd*q.slope)/Math.hypot(1,q.slope)
       return Math.abs(hd)<7.5&&Math.abs(ho)>=1&&Math.abs(ho)<=q.half+1&&Math.sign(ho)===-lane})
     ok=pocket&&Math.abs(lat)>=1&&partner&&r.contact&&!r.crash&&(i!==0||r.speed<6)&&(i!==2||r.speed<.8)
   }else ok=atLine&&Math.abs(off)<=q.half&&(k!=='messenger'||(r.contact&&!r.crash))
   if(ok){
     if(k==='messenger'){if(i<3)g.parcels++;else if(g.parcels){g.parcels--;g.delivered++}}
     else g.points++
   }
   if(ok||r.d>q.d+((k==='scenic'||k==='parking'||k==='crew')?5:0)){
     g.active++;g.dwell=0
   }else break
 }
 if(r.d<s.end.d)return null
 const endFrac=Math.max(0,Math.min(1,(s.end.d-p.d)/(r.d-p.d||1)))
 if(Math.abs(p.x+(r.x-p.x)*endFrac-s.end.x)>(s.half+5)*Math.hypot(1,s.end.slope))return {score:null,reason:'Missed the finish banner'}
 const score=k==='messenger'?Math.min(g.delivered,g.fallen?2:3):k==='gentle'?(g.fallen?1:g.points===s.gates.length?3:2):g.points
 return {score,reason:''}
}


// Three consignments share a single journey between Tarnholt's two real village
// clusters. Follow the open meadow, not a fictitious settlement up on the piste.
// Anchor to the Duckling runout so moving the local map translates every counter.
export function villageRound(base){
 const anchor={x:base.x-215,d:base.d+31},gradient=4.7
 const at=(n,side=0)=>({x:anchor.x+gradient*n+side*Math.hypot(1,gradient),d:anchor.d+n,slope:gradient})
 const gates=[4,8,12,62,66,70].map(n=>({...at(n),half:3.7,width:7.4}))
 return {start:at(0),end:at(75),gates,path:d=>at(d-anchor.d),half:12}
}
