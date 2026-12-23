// Leaderboards on this device: a top ten for every piste and discipline,
// skis and snowboard apart, and a Highest Jump board for every mountain.
// Also the player's name, which best a piste shows when the runs have been
// reshaped (the earlier line's best is kept and labelled, never rewritten)
// and the medal such a best keeps. Nothing here goes online. Pure: no DOM
// and no Three.js; every function takes the storage it reads, so tests can
// hand it a stub.
import {mountains,makeCourse} from './trails.js'
import {modes,settingsFor} from './config.js'
import {lineFor} from './identity.js'
import {parseDay,hours,forecastSkies as skies} from './day.js'
import {medal,par,ride,soon,parSoon,targetsKnown} from './goals.js'
import {lineOf,recordKey} from './save.js'
import {modes29,par29,jumps29} from './boards-29.js'

export {lineOf}
// The browser's storage, asked for only when it is used: a private window may refuse it.
export const store={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),key:i=>localStorage.key(i),get length(){return localStorage.length}}
const json=(s,k)=>{try{return JSON.parse(s.getItem(k))}catch{return null}}
const put=(s,k,v)=>{try{s.setItem(k,JSON.stringify(v));return true}catch{return false}}
const keys=s=>{
  const out=[]
  try{for(let i=0;i<s.length;i++)out.push(s.key(i))}catch{}
  return out.filter(k=>typeof k==='string')
}
const top=10
export const earlierLine='Earlier line'
// Today on this device, as 2026-12-18. Only ever shown, never simulated.
export const today=(t=new Date())=>t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0')
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
export const dateText=t=>/^\d{4}-\d\d-\d\d$/.test(t||'')?+t.slice(8)+' '+months[+t.slice(5,7)-1]+' '+t.slice(0,4):''

// The name on this device's records. null: never asked; '': the player
// said not now. Letters, digits, spaces and a little punctuation, up to 16
// characters; it is only ever shown here, as text.
export const nameKey='aw2.name',nameMax=16
export function cleanName(v){
  const text=String(v??'').normalize('NFC').replace(/[\p{C}<>&"`\\]/gu,'').replace(/\s+/g,' ').trim()
  return Array.from(text).slice(0,nameMax).join('').trim()
}
export function nameOf(s=store){
  const v=json(s,nameKey)
  return typeof v==='string'?cleanName(v):null
}
export const setName=(v,s=store)=>put(s,nameKey,cleanName(v))
// Ask once, when the first record is set; Settings and the boards change it any time.
export const askName=(s=store)=>nameOf(s)===null
// A record from before there was a name, or set while there was none, carries the current one.
export const who=(entry,s=store)=>entry?.n||nameOf(s)||'You'
// What to fill the box with: the name, or the nickname used online on this device.
export const nameHint=(s=store)=>nameOf(s)||cleanName(json(s,'aw2.nickname')||'')

// The line a solo run is on now.
export const lineNow=lineFor
// Solo free ski's line 2 is no old line: the Winter Atlas, stories and pasted runs are ridden on it.
export const plainLine='Without the side lines'
const plain=(mode,route,line,n)=>line===2&&lineNow(mode,route,n)>2
export const lineName=(mode,route,line,n)=>plain(mode,route,line,n)?plainLine:earlierLine
const stockOf=(n,tuning)=>Object.entries(tuning||{}).every(([k,v])=>v===(k==='powder'?mountains[n].snow:100))

// Which best a piste shows, in this order: this line with the player's own
// steering setting, this line with steering assist (2.8's default), then the
// same two from each earlier line. `get` reads a save.js key (main.js read).
// In the park, Trick assist picks its own bests (save.js recordKey): `trick`.
export function bestOf(c,mode,player,get){
  const own=!!player.prefs.assist,{m,route,tuning,dayKey}=c
  // The map asks a race course for its free ski best, which is on a line of its own.
  const now=c.mode===mode||lineOf(c)<2?lineOf(c):lineNow(mode,route,c.mountain)
  for(let line=now;line>0;line--)for(const assist of own?[true]:[false,true]){
    const v=get(recordKey({m,route,tuning,dayKey,line},mode,{...player,prefs:{...player.prefs,assist}}))
    if(typeof v==='number'&&v>0)return {v,assist:assist&&!own,earlier:line<now,...plain(mode,route,line,c.mountain)?{plain:true}:{},...mode==='park'&&line>1&&player.prefs.trickassist?{trick:true}:{}}
  }
  return {v:0,assist:false,earlier:false}
}
// The medal a best set on the earlier line keeps: what it won there, or what
// it is worth now if that is better. A plain piste's 2.9 references are
// frozen (boards-29.js). A studio piste or a snow report had its own: the
// reference rider down that exact piste as 2.9 built it, which trails.js
// still builds (line 1), so it is ridden once per device (goals.js ride)
// and kept under aw2.ref29. A park's needs no ride: 2.9 counted its jumps.
// `c` is the course of that mode, or any object with `mountain` (or `m`),
// `route`, `mode` and, if not plain, `tuning` and `dayKey`.
const better=(a,b)=>a<0?b:b<0?a:Math.min(a,b)
const before=new Map()
// 2.9's park targets: 330, 200 and 100 points a jump, the kicker two (goals.js at 8b4af9d).
const park29=old=>{const j=old.rolls.length+(old.kicker?2:0);return [j*330,j*200,j*100]}
const timed29=p=>p?[p*.965,p*1.05,p*1.18]:null
// Which 2.9 reference a best needs: [frozen targets] or {key, old()} for one to ride.
function ref29(c,board){
  const n=c.mountain??mountains.indexOf(c.m),id=mountains[n]?.id,mode=c.mode,day=(c.dayKey||'').replace(/n$/,'')
  // New peaks have no earlier-line times or park references.
  if(!id||!Object.hasOwn(par29,id))return [null]
  const tuning=settingsFor(mountains[n],c.tuning),stock=stockOf(n,tuning)
  if(stock&&!day){
    if(mode==='park'){const j=jumps29[id][c.route];return [j?[j*330,j*200,j*100]:null]}
    const i=modes29.indexOf(mode)
    return [timed29(i<0?0:par29[id][c.route]?.[i*2+(board?1:0)])]
  }
  if(mode==='free'||!mountains[n].runs[c.route])return [null]
  // Board rows omit default tuning; Records hands us a full course. Both
  // describe the same ride. Older boards stored default snow reports using
  // the shorter key, so continue to read it without rewriting the save.
  const prefix=[id,c.route,mode,+board]
  return {key:[...prefix,...Object.values(tuning),day].join('.'),oldKey:stock&&day?[...prefix,day].join('.'):null,park:mode==='park',
    // Its own seed for goals.js's cache, which would otherwise take it for today's piste.
    // Copied without reading its getters: the lift plan (c.lift) would cost more than the slice.
    old:()=>{const old=makeCourse(n,c.route,tuning,mode,parseDay(day),1);return Object.defineProperties({},{...Object.getOwnPropertyDescriptors(old),seed:{value:'line1.'+old.seed,writable:true,enumerable:true}})}}
}
// The 2.9 references ridden on this device, kept so each is ridden once (a
// best on the earlier line never changes, nor does the piste it was set on).
// {<ref29 key>: par} under aw2.ref29, newest last, at most refMost.
export const refKey='aw2.ref29',refMost=400
function refRead(s,{key,oldKey}){
  const all=json(s,refKey)
  if(!all||typeof all!=='object')return
  for(const k of oldKey?[key,oldKey]:[key]){
    const v=all[k]
    if(Number.isFinite(v)&&v>=0)return v
  }
}
function refKeep(s,key,p){
  const all=json(s,refKey),o=all&&typeof all==='object'&&!Array.isArray(all)?all:{}
  delete o[key];o[key]=p
  const ks=Object.keys(o)
  for(const k of ks.slice(0,Math.max(0,ks.length-refMost)))delete o[k]
  put(s,refKey,o)
}
// undefined: it would need a ride and `ride` is false.
function targets29(c,board,ride=true,s=store){
  const ref=ref29(c,board)
  if(Array.isArray(ref))return ref[0]
  if(!before.has(ref.key)){
    if(ref.park)before.set(ref.key,park29(ref.old()))
    else{
      let p=refRead(s,ref)
      if(p===undefined){
        if(!ride)return undefined
        p=par(ref.old(),board)
        refKeep(s,ref.key,p)
      }
      before.set(ref.key,timed29(p))
    }
  }
  return before.get(ref.key)
}
export function keptMedal(c,board,value,now=medal(c,board,value),s=store){
  const t=value>0?targets29(c,board,true,s):null
  const was=t?t.findIndex(g=>c.mode==='park'?value>=g:value<=g):-1
  return better(was,now)
}
// What the screens use, so that none waits on a reference ride: whether
// keptMedal answers without one, and the ride in the background when not
// (goals.js soon). `live()` says whether the screen still wants it.
export const keptKnown=(c,board,s=store)=>targets29(c,board,false,s)!==undefined
export function keptSoon(c,board,live,s=store){
  if(keptKnown(c,board,s))return Promise.resolve()
  const ref=ref29(c,board)
  return soon('ref29.'+ref.key,()=>{
    const g=ride(ref.old(),board)
    return {run:g.run,done:()=>{const p=g.done();refKeep(s,ref.key,p);before.set(ref.key,timed29(p))}}
  },live)
}
// The same for any best's medal: this line's reference (goals.js par) and,
// for a best with one on the earlier line (`earlier`), 2.9's.
export const medalKnown=(c,board,earlier,s=store)=>targetsKnown(c,board)&&(!earlier||keptKnown(c,board,s))
export const medalSoon=(c,board,earlier,live,s=store)=>Promise.all([parSoon(c,board,live),earlier?keptSoon(c,board,live,s):null])

// Every best key save.js writes, read back:
// aw2.best.<mountain>.<route>.<mode>.<board>.<assist>.<7 tuning values>[.day<key>][.trick][.l<line>]
// (.trick: park points with Trick assist, line 2 on)
export function parseBest(key){
  if(typeof key!=='string'||!key.startsWith('aw2.best.'))return null
  const p=key.slice(9).split('.'),n=mountains.findIndex(m=>m.id===p[0]),route=+p[1],mode=p[2]
  if(n<0||!mountains[n].all[route]||!Object.hasOwn(modes,mode)||!/^[01]$/.test(p[3]||'')||!/^[01]$/.test(p[4]||''))return null
  const tuning=p.slice(5,12).map(Number)
  if(tuning.length<7||tuning.some(v=>!Number.isFinite(v)))return null
  let rest=p.slice(12),day='',l=1,trick=false
  if(/^day/.test(rest[0]||'')){day=rest[0].slice(3);rest=rest.slice(1)}
  if(rest[0]==='trick'){trick=true;rest=rest.slice(1)}
  if(/^l\d+$/.test(rest[0]||'')){l=+rest[0].slice(1);rest=rest.slice(1)}
  if(rest.length||trick&&(mode!=='park'||l<2))return null
  return {n,route,mode,board:p[3]==='1',assist:p[4]==='1',...trick?{trick}:{},day,line:l,stock:tuning.every((v,i)=>v===(i===0?mountains[n].snow:100))}
}

// The top ten of one piste in one discipline on one sport. Kept under
// aw2.top.<mountain>.<route>.<mode>.<board>; each entry is the value (time
// or points), the name, the date, steering assist, the line, the snow
// report, the medal won and, in the park, Trick assist (k, only when on).
// Bests from before the boards were made join from their own keys, which
// are only read.
export const topKey=(n,route,mode,board)=>`aw2.top.${mountains[n].id}.${route}.${mode}.${+board}`
const okEntry=e=>!!e&&typeof e==='object'&&typeof e.v==='number'&&e.v>0&&Number.isFinite(e.v)
const order=mode=>mode==='park'?(a,b)=>b.v-a.v||(a.t||'').localeCompare(b.t||''):(a,b)=>a.v-b.v||(a.t||'').localeCompare(b.t||'')
function stored(s,n,route,mode,board){
  const list=json(s,topKey(n,route,mode,board))
  return Array.isArray(list)?list.filter(okEntry).map(e=>({v:e.v,n:typeof e.n==='string'?cleanName(e.n):'',t:typeof e.t==='string'?e.t:'',a:!!e.a,l:Number.isInteger(e.l)&&e.l>0?e.l:1,d:typeof e.d==='string'?e.d:'',m:Number.isInteger(e.m)?e.m:-1,...e.k===true?{k:true}:{}})):[]
}
// Ten a line, best first.
function trim(list,mode){
  const sorted=[...list].sort(order(mode)),count={}
  return sorted.filter(e=>(count[e.l]=(count[e.l]||0)+1)<=top)
}
// Tied values share a place.
function ranked(list,mode){
  const sorted=[...list].sort(order(mode))
  return sorted.map(e=>({...e,rank:1+sorted.filter(o=>mode==='park'?o.v>e.v:o.v<e.v).length}))
}
// A finished run goes on the board if it makes the top ten of its line.
// Returns its place, or 0 when it did not make it (or the piste was tuned
// in the studio, which makes it another piste).
export function addRun(s,{c,mode,board:b,assist,trick=false,value,medal:m=-1,date=today(),name=nameOf(s)}){
  if(!(value>0)||!Number.isFinite(value)||!stockOf(c.mountain,c.tuning))return 0
  const n=c.mountain,entry={v:value,n:name||'',t:date,a:!!assist,l:lineOf(c),d:c.dayKey||'',m,...mode==='park'&&trick?{k:true}:{}}
  const list=trim([...stored(s,n,c.route,mode,b),entry],mode)
  if(!list.includes(entry)||!put(s,topKey(n,c.route,mode,b),list))return 0
  // Its place among everything the board shows for its line, older bests included.
  return board(s,{n,route:c.route,mode,board:b},entry.l).now.find(e=>!e.old&&e.v===entry.v&&e.t===entry.t)?.rank||0
}
// What the board for one piste shows: this line's top ten and, labelled,
// each earlier line's own, newest first. `line` is the line the runs are on now.
export function board(s,{n,route,mode,board:b},line=lineNow(mode,route,n)){
  const own=stored(s,n,route,mode,b),all=[...own]
  for(const key of keys(s)){
    const p=parseBest(key)
    if(!p||p.n!==n||p.route!==route||p.mode!==mode||p.board!==!!b||!p.stock)continue
    const v=json(s,key)
    if(!(typeof v==='number'&&v>0))continue
    // The same run is often on the board already, written there as it was set.
    if(own.some(e=>e.v===v&&e.a===p.assist&&!!e.k===!!p.trick&&e.l===p.line&&e.d===p.day))continue
    all.push({v,n:'',t:'',a:p.assist,l:p.line,d:p.day,m:-1,old:true,...p.trick?{k:true}:{}})
  }
  const part=f=>ranked(all.filter(f),mode).slice(0,top)
  return {line,now:part(e=>plain(mode,route,line)?e.l===line:e.l>=line),earlier:Array.from({length:line-1},(_,i)=>part(e=>e.l===line-1-i)).flat()}
}
// What a snow report adds to a row: the hour and the sky, or night.
export function dayNote(d){
  const p=parseDay((d||'').replace(/n$/,''))
  return [p?hours[p.hour].clock+' '+skies[p.sky].label.toLowerCase():'',/n$/.test(d||'')?'night':''].filter(Boolean).join(' · ')
}
export const valueText=(mode,v,elapsed)=>mode==='park'?Math.round(v).toLocaleString('en-US')+' pts':elapsed(v)

// Which ghosts to let go when one is kept under `key`: the oldest past a
// dozen on the same line. Ghosts from another line are neither counted nor
// dropped, so a reshape never costs one (they are raced only on their line).
const lineOfKey=k=>+(k.match(/\.l(\d+)$/)?.[1]||1)
export function keepGhosts(list,key,most=12){
  const kept=list.filter(k=>typeof k==='string'&&k!==key),gone=[],now=lineOfKey(key)
  kept.push(key)
  while(kept.filter(k=>lineOfKey(k)===now).length>most)gone.push(kept.splice(kept.findIndex(k=>lineOfKey(k)===now),1)[0])
  return {kept,gone}
}

// The Highest Jump board: the biggest air of every run, measured as the
// height of the rider above the snow under them at the top of a flight
// (r.peak, which physics and tricks.js keep during every flight). Ten a
// mountain and sport under aw2.jumps.<mountain>.<board>; the overall board
// is the best ten of all of them.
export const jumpKey=(id,board)=>`aw2.jumps.${id}.${+board}`
export const leastJump=.5
const okJump=(e,m)=>!!e&&typeof e==='object'&&typeof e.h==='number'&&e.h>0&&e.h<200&&Number.isInteger(e.r)&&!!m?.all[e.r]
const byHeight=(a,b)=>b.h-a.h||(a.t||'').localeCompare(b.t||'')
function jumpList(s,id,b){
  const list=json(s,jumpKey(id,b))
  const m=mountains.find(p=>p.id===id)
  return Array.isArray(list)?list.filter(e=>okJump(e,m)).map(e=>({h:e.h,n:typeof e.n==='string'?cleanName(e.n):'',t:typeof e.t==='string'?e.t:'',r:e.r,o:Object.hasOwn(modes,e.o)?e.o:'free',l:Number.isInteger(e.l)?e.l:1,k:typeof e.k==='string'?e.k:'',id})):[]
}
// One mountain (index) or, with n=null, every mountain.
export function jumps(s,{n=null,board:b}){
  const all=n==null?mountains.flatMap(m=>jumpList(s,m.id,b)):jumpList(s,mountains[n].id,b)
  const sorted=all.sort(byHeight).slice(0,top)
  return sorted.map(e=>({...e,mountain:mountains.findIndex(m=>m.id===e.id),rank:1+sorted.filter(o=>o.h>e.h).length}))
}
export const highest=(s,n,b)=>jumps(s,{n,board:b})[0]?.h||0
export const heightText=h=>h.toFixed(1)+' m'
// Measures one run. main.js calls land() on every landing; the run's
// biggest air is written as one entry as soon as it is flown (so it is kept
// if the run is left), and the player hears about a record as it falls.
export function jumpRun(s,{c,board,mode=c.mode,name=nameOf(s),date=today(),id=Date.now().toString(36)}){
  const m=c.m.id,peak=highest(s,c.mountain,board),all=highest(s,null,board)
  return {h:0,record:'',said:0,peak,all,
    land(r,style){
      // A fall is not a jump landed.
      if(style?.landing==='fall')return ''
      const h=Math.round((r?.peak||0)*100)/100
      if(!(h>=leastJump)||!Number.isFinite(h)||h<=this.h)return ''
      this.h=h
      const list=[...jumpList(s,m,board).filter(e=>e.k!==id),{h,n:name||'',t:date,r:c.route,o:mode,l:lineOf(c),k:id}].sort(byHeight).slice(0,top)
      put(s,jumpKey(m,board),list.map(({id,...e})=>e))
      // A first jump on a mountain is a record only once it is a real one.
      if(h<=Math.max(this.peak,1)||h<this.said+.2)return ''
      this.said=h
      this.record=h>this.all?'all':'peak'
      return (this.record==='all'?'New highest jump':'Highest jump on '+c.m.name)+' · '+heightText(h)
    }
  }
}
// The line on the home slide's Leaderboards row.
export function summary(s=store,b=false){
  const h=highest(s,null,b),name=nameOf(s)
  return [name?'Playing as '+name:'Top ten on this device',h?'Highest jump '+heightText(h):'skis and snowboard apart'].join(' · ')
}
