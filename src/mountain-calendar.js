// The mountain noticeboard uses UTC dates from the device clock, offline.
// Only today's and this week's counters are stored; existing save records are never read.
export const calendarKey='alpineworld.mountain-calendar.v1'
const DAY=86400000,mod=(x,n)=>(x%n+n)%n
const cap=(x,n)=>Number.isInteger(x)&&x>=0?Math.min(n,x):0
const okID=x=>typeof x==='string'&&/^[a-z0-9_-]{1,64}$/i.test(x)&&!['__proto__','constructor','prototype'].includes(x)
const offset=id=>Array.from(id).reduce((n,c,i)=>n+(i+1)*c.charCodeAt(0),0)
const iso=d=>new Date(d*DAY).toISOString()
const stamp=t=>{const daily=Math.floor(+t/DAY);return {daily,weekly:daily-mod(daily+3,7)}} // 1970-01-01 was Thursday
const tier=(score,bands)=>bands.reduce((n,b)=>n+(score>=b),0)
const medals=['No medal yet','Bronze','Silver','Gold']
const numericFinish=e=>Number.isInteger(e.route)&&e.route>=0
const fieldMedal=m=>typeof m==='string'?['none','bronze','silver','gold'].indexOf(m):m
// Tarnholt's story Last Lift is not a field sign. Firnhallow's Last Lift
// *is* a sign and can be armed on a fresh profile, like its other nine trials.
const eligible=(a,s)=>s.solo!==false&&s.kind!=='crew'&&s.id!=='tarnholt-together'&&
 (a.id!=='tarnholt'||(s.id!=='last-lift'&&!/^last[- ]lift$/i.test(s.name)))
export function calendarFieldArea(map,sites){
 return {id:map.id,name:map.name,trials:sites.map(({id,name,piste,kind,solo})=>
   ({id,name,piste,kind,solo:solo!==false&&kind!=='crew'}))}
}
const dailyCards=[
 ['Hold your line','Finish the named piste. Fewer falls earn a better mark.','Finish','At most one fall','No falls'],
 ['Open space','Ride the named piste and give obstacles a wide berth.','Finish','No obstacle hits','No hits or falls'],
 ['Second lap','Return to the named piste for an unhurried set of laps.','One finish','Two finishes','Three finishes']
]
const weeklyCards=[
 ['Piste passport','Stamp different pistes on this mountain. Repeat laps keep their first stamp.','One piste','Three different pistes','Five different pistes',[1,3,5],'different pistes'],
 ['Patrol points','Each finish earns a point, plus one for no falls and one for no obstacle hits.','One point','Six points','Twelve points',[1,6,12],'points'],
 ['Lap club','Complete a series of runs here. Repeat pistes count; speed does not.','One finish','Three finishes','Seven finishes',[1,3,7],'finishes']
]
function definition(a,p,type){
 const field=Array.isArray(a.trials),day=type==='daily',start=p[type],seed=offset(a.id),n=day?start:Math.floor(start/7)
 const meta={id:[a.id,type,iso(start).slice(0,10)].join('/'),label:day?'Daily challenge':'Weekly challenge',periodStart:iso(start),resetAt:iso(start+(day?1:7))}
 if(field&&day){
   const pool=a.trials.filter(s=>okID(s.id)&&eligible(a,s)),site=pool[mod(seed+n,pool.length)]
   return {...meta,field:true,variant:'mark',trialId:site?.id,title:site?.name||'Field day',description:'Ski to the field start and earn a fresh trial medal. Its usual rules apply.',bronze:'Trial bronze',silver:'Trial silver',gold:'Trial gold',bands:[1,2,3],unit:'mark'}
 }
 if(field){
   const points=mod(seed+n,2)===1
   return {...meta,field:true,variant:points?'fieldPoints':'fieldStamps',title:points?'Field honours':'Field passport',description:points?'Each trial contributes its best medal this week: bronze 1, silver 2, gold 3.':'Medal at different '+a.name+' trial signs. Repeating a sign does not add a stamp.',bronze:points?'One point':'One trial',silver:points?'Five points':'Three different trials',gold:points?'Nine points':'Five different trials',bands:points?[1,5,9]:[1,3,5],unit:points?'points':'different trials'}
 }
 if(day){
   const route=mod(seed+n,a.routes.length),variant=mod(seed+n+Math.floor(n/a.routes.length),dailyCards.length)
   const [title,description,bronze,silver,gold]=dailyCards[variant]
   return {...meta,route,variant,title:title+' · '+a.routes[route],description,bronze,silver,gold,bands:[1,2,3],unit:variant===2?'finishes':'mark'}
 }
 const variant=mod(seed+n,weeklyCards.length),[title,description,bronze,silver,gold,bands,unit]=weeklyCards[variant]
 return {...meta,variant,title,description,bronze,silver,gold,bands,unit}
}
const blank=()=>({score:0,marks:{}})
function cleanRow(raw){
 const row=blank()
 if(raw&&typeof raw==='object'){
   row.score=cap(raw.score,99)
   if(raw.marks&&typeof raw.marks==='object')for(const [k,v] of Object.entries(raw.marks).slice(0,32))if(okID(k)&&cap(v,3))row.marks[k]=cap(v,3)
 }
 return row
}
function slot(state,p,key){
 let s=state[key]
 if(!s||s.start!==p[key]||!s.areas||typeof s.areas!=='object'||Array.isArray(s.areas)||Object.keys(s.areas).length>32)state[key]=s={start:p[key],areas:{}}
 return s.areas
}
function advance(c,r,e,type){
 if(c.field){
   const rank=fieldMedal(e.medal)
   if(type==='daily'){if(e.trialId===c.trialId)r.score=Math.max(r.score,rank)}
   else {
     r.marks[e.trialId]=Math.max(r.marks[e.trialId]||0,rank)
     r.score=c.variant==='fieldPoints'?Object.values(r.marks).reduce((a,b)=>a+b,0):Object.keys(r.marks).length
   }
 }else if(type==='daily'){
   if(c.route!==e.route)return
   const v=c.variant===0?1+(Number.isInteger(e.falls)&&e.falls>=0&&e.falls<=1)+(e.falls===0):
     c.variant===1?1+(e.hits===0)+(e.hits===0&&e.falls===0):r.score+1
   r.score=Math.max(r.score,v)
 }else if(c.variant===0){r.marks[e.route]=1;r.score=Object.keys(r.marks).length}
 else r.score+=c.variant===1?1+(e.falls===0)+(e.hits===0):1
 r.score=Math.min(r.score,99)
}
export function createCalendar({store={getItem:k=>globalThis.localStorage.getItem(k),setItem:(k,v)=>globalThis.localStorage.setItem(k,v)},now=Date.now}={}){
 let state={},lastRaw,available=true
 const tokens=new WeakMap()
 function read(){
   let raw
   try{raw=store.getItem(calendarKey)}catch{available=false;return} // session fallback on private/blocked storage
   if(raw===lastRaw)return
   lastRaw=raw
   try{const v=raw&&raw.length<65000?JSON.parse(raw):null;state={daily:v?.daily,weekly:v?.weekly}}catch{state={}}
 }
 function persist(){
   try{const raw=JSON.stringify(state);store.setItem(calendarKey,raw);lastRaw=raw;available=true}catch{available=false}
 }
 function supported(a){return !!a&&okID(a.id)&&(Array.isArray(a.trials)?a.trials.length>0:Array.isArray(a.routes)&&a.routes.length>0)}
 function view(a){
   if(!supported(a))return null
   const p=stamp(now());read();const out={}
   for(const type of ['daily','weekly']){
     const c=definition(a,p,type),r=cleanRow(slot(state,p,type)[a.id]),medal=tier(r.score,c.bands)
     out[type]={...c,medal,progressText:c.unit==='mark'?medals[medal]:Math.min(r.score,c.bands[2])+' / '+c.bands[2]+' '+c.unit}
   }
   return out
 }
 function begin(a){
   if(!supported(a))return null
   const token={},time=+now();tokens.set(token,{a,time,p:stamp(time)});return token
 }
 function finish(token,event){
   const job=tokens.get(token),earned=[]
   if(!job)return earned
   tokens.delete(token);if(!event)return earned
   const {a,p,time}=job,t=+now(),end=stamp(t)
   if(t<time)return earned
   if(Array.isArray(a.trials)){
     const m=fieldMedal(event.medal)
     if(!okID(event.trialId)||!a.trials.some(s=>s.id===event.trialId)||!Number.isInteger(m)||m<1||m>3)return earned
   }else if(!numericFinish(event)||event.route>=a.routes.length)return earned
   read();let changed=false
   for(const type of ['daily','weekly']){
     if(end[type]!==p[type])continue
     const c=definition(a,p,type),areas=slot(state,p,type),r=cleanRow(areas[a.id]),prev=tier(r.score,c.bands),before=JSON.stringify(r)
     advance(c,r,event,type)
     if(before!==JSON.stringify(r)){areas[a.id]=r;changed=true}
     const medal=tier(r.score,c.bands);if(medal>prev)earned.push({period:type,title:c.title,medal})
   }
   if(changed)persist()
   return earned
 }
 return {view,begin,finish,get persistent(){return available}}
}

