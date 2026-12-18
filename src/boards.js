// Leaderboards on this device: a top ten for every piste and discipline,
// skis and snowboard apart, and a Highest Jump board for every mountain.
// Also the player's name, which best a piste shows when the runs have been
// reshaped (the earlier line's best is kept and labelled, never rewritten)
// and the medal such a best keeps. Nothing here goes online. Pure: no DOM
// and no Three.js; every function takes the storage it reads, so tests can
// hand it a stub.
import {mountains,makeCourse} from './trails.js'
import {modes} from './config.js'
import {parseDay,hours,skies} from './day.js'
import {medal,targets} from './goals.js'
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

// The line the runs are on now (every course has the same one).
let line=0
export const lineNow=()=>line||(line=lineOf(makeCourse(0,4,{},'free')))
const stockOf=(n,tuning)=>Object.entries(tuning||{}).every(([k,v])=>v===(k==='powder'?mountains[n].snow:100))

// Which best a piste shows, in this order: this line with the player's own
// steering setting, this line with steering assist (2.8's default), then the
// same two from the earlier line. `get` reads a save.js key (main.js read).
// In the park, Trick assist picks its own bests (save.js recordKey): `trick`.
export function bestOf(c,mode,player,get){
  const own=!!player.prefs.assist,old=lineOf(c)>1?{...c,line:1}:null
  const at=(course,assist)=>{
    const v=get(recordKey(course,mode,{...player,prefs:{...player.prefs,assist}}))
    return typeof v==='number'&&v>0?v:0
  }
  const tries=[[c,own],...own?[]:[[c,true]],...old?[[old,own],...own?[]:[[old,true]]]:[]]
  for(const [course,assist] of tries){
    const v=at(course,assist)
    if(v)return {v,assist:assist&&!own,earlier:course===old,...mode==='park'&&course!==old&&lineOf(course)>1&&player.prefs.trickassist?{trick:true}:{}}
  }
  return {v:0,assist:false,earlier:false}
}
// The medal a best set on the earlier line keeps: what it won there, or what
// it is worth now if that is better. A plain piste's 2.9 references are
// frozen (boards-29.js). A studio piste or a snow report had its own: the
// reference rider down that exact piste as 2.9 built it, which trails.js
// still builds (line 1), so it is ridden once (goals.js par, a moment the
// first time). `c` is the course of that mode, or any object with `mountain`
// (or `m`), `route`, `mode` and, if not plain, `tuning` and `dayKey`.
const better=(a,b)=>a<0?b:b<0?a:Math.min(a,b)
const before=new Map()
function targets29(c,board){
  const n=c.mountain??mountains.indexOf(c.m),id=mountains[n]?.id,mode=c.mode,day=(c.dayKey||'').replace(/n$/,'')
  if(!id)return null
  if(stockOf(n,c.tuning)&&!day){
    if(mode==='park'){const j=jumps29[id][c.route];return j?[j*330,j*200,j*100]:null}
    const i=modes29.indexOf(mode),p=i<0?0:par29[id][c.route]?.[i*2+(board?1:0)]
    return p?[p*.965,p*1.05,p*1.18]:null
  }
  if(mode==='free'||!mountains[n].runs[c.route])return null
  const key=[n,c.route,mode,+board,...Object.values(c.tuning||{}),day].join('.')
  if(!before.has(key)){
    // Its own seed for goals.js's cache, which would otherwise take it for today's piste.
    const old=makeCourse(n,c.route,c.tuning||{},mode,parseDay(day),1)
    before.set(key,targets({...old,seed:'line1.'+old.seed},board))
  }
  return before.get(key)
}
export function keptMedal(c,board,value,now=medal(c,board,value)){
  const t=value>0?targets29(c,board):null
  const was=t?t.findIndex(g=>c.mode==='park'?value>=g:value<=g):-1
  return better(was,now)
}

// Every best key save.js writes, read back:
// aw2.best.<mountain>.<route>.<mode>.<board>.<assist>.<7 tuning values>[.day<key>][.trick][.l<line>]
// (.trick: park points with Trick assist, line 2 on)
export function parseBest(key){
  if(typeof key!=='string'||!key.startsWith('aw2.best.'))return null
  const p=key.slice(9).split('.'),n=mountains.findIndex(m=>m.id===p[0]),route=+p[1],mode=p[2]
  if(n<0||!mountains[n].runs[route]||!Object.hasOwn(modes,mode)||!/^[01]$/.test(p[3]||'')||!/^[01]$/.test(p[4]||''))return null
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
// the earlier line's. `line` is the line the runs are on now.
export function board(s,{n,route,mode,board:b},line=lineNow()){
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
  return {line,now:part(e=>e.l>=line),earlier:part(e=>e.l<line)}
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
const okJump=e=>!!e&&typeof e==='object'&&typeof e.h==='number'&&e.h>0&&e.h<200&&Number.isInteger(e.r)&&mountains[0].runs[e.r]!==undefined
const byHeight=(a,b)=>b.h-a.h||(a.t||'').localeCompare(b.t||'')
function jumpList(s,id,b){
  const list=json(s,jumpKey(id,b))
  return Array.isArray(list)?list.filter(okJump).map(e=>({h:e.h,n:typeof e.n==='string'?cleanName(e.n):'',t:typeof e.t==='string'?e.t:'',r:e.r,o:Object.hasOwn(modes,e.o)?e.o:'free',l:Number.isInteger(e.l)?e.l:1,k:typeof e.k==='string'?e.k:'',id})):[]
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
