import test from 'node:test'
import assert from 'node:assert/strict'
import {calendarKey,createCalendar} from '../src/mountain-calendar.js'
import {mountains} from '../src/trails.js'
import {challengeSites} from '../src/tarnholt-challenges.js'

const DAY=86400000,base=Date.parse('2026-12-22T12:00:00Z')
const areas=mountains.map(m=>({id:m.id,name:m.name,routes:m.all.map(row=>row[0])}))
const field={id:'tarnholt',name:'Tarnholt',trials:challengeSites().map(({id,name,kind})=>({id,name,solo:kind!=='crew'}))}
const [vento,arolla]=areas
const memory=()=>{const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}}
function setup(at=base,store=memory()){
 let t=at;const now=()=>t,cal=createCalendar({store,now})
 return {cal,store,now,ride:(a,e)=>cal.finish(cal.begin(a),e),set:x=>{t=+x},get:()=>t}
}
const pass=route=>({route,falls:0,hits:0})
function findDay(kind,which='daily'){
 const h=setup()
 for(let i=0;i<60;i++){
   h.set(base+i*DAY)
   if(h.cal.view(vento)[which].variant===kind)return h
 }
 throw Error('Missing variant')
}

test('each of the 16 boards visits its full 12-piste roster every 12 days; fresh local Bronze possible with either equipment',()=>{
 assert.equal(areas.length,16)
 for(const a of areas){
   const h=setup(),routes=new Set(),dailyIDs=new Set(),types=new Set()
   for(let d=0;d<12;d++){
     h.set(base+d*DAY)
     const c=h.cal.view(a).daily
     assert.equal(c.medal,0);assert.ok(c.title.includes(a.routes[c.route]));assert.ok(c.bronze&&c.silver&&c.gold)
     types.add(c.variant);routes.add(c.route);dailyIDs.add(c.id)
     const e={route:c.route,hits:4,falls:3,board:d%2===0}
     assert.equal(h.ride(a,e).find(x=>x.period==='daily').medal,1)
   }
   assert.equal(routes.size,12);assert.equal(dailyIDs.size,12);assert.equal(types.size,3)
 }
})
test('rotation is deterministic across isolated local profiles, independent of save and time zone',()=>{
 const a=setup(Date.parse('2027-01-03T00:15:00+02:00')),b=setup(Date.parse('2027-01-02T22:15:00Z'))
 assert.deepEqual(a.cal.view(arolla),b.cal.view(arolla))
 assert.equal(a.cal.view(arolla).weekly.periodStart,'2026-12-28T00:00:00.000Z')
 assert.equal(a.cal.view(arolla).weekly.resetAt,'2027-01-04T00:00:00.000Z')
 assert.equal(a.cal.view(arolla).daily.resetAt,'2027-01-03T00:00:00.000Z')
})
test('daily control objective supports improvements and a later poor run never costs a medal',()=>{
 const h=findDay(0),route=h.cal.view(vento).daily.route
 for(const [falls,medal] of [[2,1],[1,2],[0,3],[3,3]]){
   h.ride(vento,{route,falls});assert.equal(h.cal.view(vento).daily.medal,medal)
 }
})
test('daily open-space objective requires real zero hit and fall counters',()=>{
 const h=findDay(1),route=h.cal.view(vento).daily.route
 for(const [event,medal] of [[{},1],[{hits:0,falls:2},2],[{hits:0,falls:0},3]]){
   h.ride(vento,{route,...event});assert.equal(h.cal.view(vento).daily.medal,medal)
 }
})
test('daily lap challenge requires three distinct, finished run tokens, not three calls',()=>{
 const h=findDay(2),d=h.cal.view(vento).daily,token=h.cal.begin(vento)
 for(let i=0;i<5;i++)h.cal.finish(token,pass(d.route))
 assert.equal(h.cal.view(vento).daily.medal,1)
 h.ride(vento,pass((d.route+1)%12));assert.equal(h.cal.view(vento).daily.medal,1)
 h.ride(vento,pass(d.route));h.ride(vento,pass(d.route))
 assert.equal(h.cal.view(vento).daily.medal,3)
 assert.equal(h.cal.view(arolla).daily.medal,0)
})
test('weekly passport first stamps only, followed by increasing grades',()=>{
 const h=findDay(0,'weekly')
 for(let k=0;k<10;k++)h.ride(vento,pass(0))
 assert.equal(h.cal.view(vento).weekly.progressText,'1 / 5 different pistes')
 for(const [route,medal] of [[1,1],[2,2],[3,2],[4,3]]){h.ride(vento,pass(route));assert.equal(h.cal.view(vento).weekly.medal,medal)}
})
test('weekly patrol points add only reported clean bonuses; enough imperfect laps can still earn gold',()=>{
 const h=findDay(1,'weekly');h.ride(vento,{route:6});assert.equal(h.cal.view(vento).weekly.progressText,'1 / 12 points')
 h.ride(vento,pass(1));assert.equal(h.cal.view(vento).weekly.progressText,'4 / 12 points')
 for(let i=0;i<8;i++)h.ride(vento,{route:3,hits:1,falls:1})
 assert.equal(h.cal.view(vento).weekly.medal,3)
})
test('weekly lap club does not require a particular piste or equipment',()=>{
 const h=findDay(2,'weekly')
 for(let i=0;i<7;i++)h.ride(vento,{...pass(i%2),board:i%2===0})
 assert.equal(h.cal.view(vento).weekly.medal,3)
})
test('all solo Tarnholt signs rotate, including D0 additions; excludes co-op and Last Lift',()=>{
 const h=setup(),a={...field,trials:[...field.trials,{id:'last-lift',name:'Last Lift'}]},ids=new Set()
 for(let d=0;d<50;d++){
   h.set(base+d*DAY)
   const {trialId}=h.cal.view(a).daily;ids.add(trialId)
   for(const [m,n] of [['bronze',1],['silver',2],['gold',3],[1,3]]){h.ride(a,{trialId,medal:m});assert.equal(h.cal.view(a).daily.medal,n)}
 }
 assert.equal(ids.size,field.trials.filter(s=>s.solo).length);assert.ok(ids.has('village-slalom'))
 assert.ok(!ids.has('tarnholt-together')&&!ids.has('last-lift'))
})
test('Tarnholt weekly honours use only the week’s best per sign; repeated gold never accumulates points',()=>{
 const h=setup()
 if(h.cal.view(field).weekly.variant!=='fieldPoints')h.set(base+7*DAY)
 const [a,b,c]=field.trials
 for(const m of ['bronze','gold','silver','gold'])h.ride(field,{trialId:a.id,medal:m})
 assert.equal(h.cal.view(field).weekly.progressText,'3 / 9 points')
 for(const site of [b,c])h.ride(field,{trialId:site.id,medal:'gold'})
 assert.equal(h.cal.view(field).weekly.medal,3)
})
test('Tarnholt weekly stamps count different signs with bronze or better, not repeats or failed trials',()=>{
 const h=setup()
 if(h.cal.view(field).weekly.variant!=='fieldStamps')h.set(base+7*DAY)
 for(const s of field.trials.slice(0,5)){
   h.ride(field,{trialId:s.id,medal:'none'})
   h.ride(field,{trialId:s.id,medal:'bronze'});h.ride(field,{trialId:s.id,medal:'bronze'})
 }
 assert.equal(h.cal.view(field).weekly.progressText,'5 / 5 different trials')
 assert.equal(h.cal.view(field).weekly.medal,3)
})
test('a run crossing UTC midnight advances only the active week, never either day',()=>{
 const h=setup(Date.parse('2026-12-22T23:59:59.999Z')),token=h.cal.begin(vento),{route}=h.cal.view(vento).daily
 h.set(h.get()+1)
 const awards=h.cal.finish(token,pass(route))
 assert.ok(!awards.some(x=>x.period==='daily'));assert.ok(awards.some(x=>x.period==='weekly'))
 assert.equal(h.cal.view(vento).daily.medal,0);assert.ok(h.cal.view(vento).weekly.medal>=1)
})
test('Monday UTC rollover drops old medals; a ride across both boundaries is not posted to the new periods',()=>{
 const h=setup(Date.parse('2027-01-03T23:59:59Z')),route=h.cal.view(vento).daily.route
 h.ride(vento,pass(route)); const token=h.cal.begin(vento);h.set(h.get()+1000)
 assert.deepEqual(h.cal.finish(token,pass(route)),[])
 const v=h.cal.view(vento);assert.equal(v.weekly.medal,0);assert.equal(v.daily.medal,0);assert.equal(v.weekly.periodStart,'2027-01-04T00:00:00.000Z')
})
test('existing records do not seed period marks; refresh restores new stamps without touching old keys',()=>{
 const h=setup();h.store.setItem('aw2.best.vento.paper','234');h.store.setItem('alpineworld.trials.v1','{"gold":22}')
 assert.equal(h.cal.view(vento).weekly.medal,0)
 h.ride(vento,pass(h.cal.view(vento).daily.route))
 assert.deepEqual(createCalendar({store:h.store,now:h.now}).view(vento),h.cal.view(vento))
 assert.equal(h.store.getItem('aw2.best.vento.paper'),'234');assert.equal(h.store.getItem('alpineworld.trials.v1'),'{"gold":22}')
 assert.equal(h.store.m.size,3)
})
test('corrupt or blocked storage cannot stop riding; an unavailable store retains progress in session',()=>{
 const h=setup();h.store.setItem(calendarKey,'{bad');assert.equal(h.cal.view(vento).weekly.medal,0)
 h.ride(vento,pass(1));assert.ok(h.cal.view(vento).weekly.medal>0)
 for(const store of [{getItem(){throw Error()},setItem(){throw Error()}},{getItem(){return null},setItem(){throw Error()}}]){
   const t=setup(base,store);t.ride(vento,pass(t.cal.view(vento).daily.route));assert.ok(t.cal.view(vento).weekly.medal>0);assert.equal(t.cal.persistent,false)
 }
})
test('unrelated/forged tokens, unknown routes or bad marks never award; valid areas are isolated',()=>{
 const h=setup();for(const event of [{route:12},{route:'2'},{trialId:'bogus',medal:3},{}])assert.deepEqual(h.ride(vento,event),[])
 for(const medal of [-1,4,NaN,'none'])assert.deepEqual(h.ride(field,{trialId:field.trials[0].id,medal}),[])
 assert.deepEqual(h.ride(field,{trialId:'bogus',medal:'gold'}),[])
 assert.deepEqual(h.cal.finish({},pass(2)),[]);assert.equal(h.cal.begin(null),null);assert.equal(h.cal.view({id:'__proto__',routes:['s']}),null)
 h.ride(arolla,pass(0));assert.equal(h.cal.view(vento).weekly.medal,0)
})
test('bounded save does not grow across months or contain names, timestamps of individual rides, profiles, or room codes',()=>{
 const h=setup()
 for(let day=0;day<92;day++){h.set(base+day*DAY);for(const a of areas)h.ride(a,{route:day%12,falls:0,hits:0,player:'SecretName',room:'SecretCode'})}
 const saved=h.store.getItem(calendarKey);assert.ok(saved.length<9000);assert.ok(!saved.includes('Secret'));assert.equal(h.store.m.size,1)
})

