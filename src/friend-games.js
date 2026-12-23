// Private friend rooms only. The host measures with the same accepted poses
// as the remote skier; no scores, text, actor IDs or reward claims on the wire.
import {demand} from '../workspace/common.js'
import {maxRiders} from './race-protocol.js'
export const gameNames=Object.freeze({track:'Follow the leader',line:'Side by side',team:'Team run'})
export const gameTips=Object.freeze({track:'Follow the host’s ski track, 2–22 m behind.',line:'Ski alongside your host, 1–8 m to the side. Match their turns.',team:'Ski the whole piste. Everyone’s finish times are added.'})
export const signalNames=Object.freeze({wave:'Wave',wait:'Wait for me',way:'This way',nice:'Well done'})
export const gameOp=op=>op==='gameStart'||op==='signal'
export const seconds=30, signalLife=3500
const day=86400000
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b
const slot=s=>typeof s==='string'&&/^[A-HJ-NP-Z2-9]{8}$/.test(s)
const own=(map,s)=>typeof s==='string'&&Object.hasOwn(map,s)
const refuse=(condition,msg)=>demand(condition,msg,409,'wait')
function trailX(trail,d){
  for(let i=trail.length-1;i>0;i--){
    const b=trail[i],a=trail[i-1],span=b[0]-a[0]
    if(span>0&&span<24&&d>=a[0]&&d<=b[0])return a[1]+(b[1]-a[1])*(d-a[0])/span
  }
  return null
}
function matches(kind,history,leader,follower){
  const a=leader.p,b=follower.p,lag=a[2]-b[2]
  if(kind==='line')return Math.abs(lag)<=4.5&&Math.abs(a[1]-b[1])>=1&&Math.abs(a[1]-b[1])<=8&&Math.abs(a[4]-b[4])<.32
  const x=trailX(history,b[2])
  return lag>=2&&lag<=22&&x!==null&&Math.abs(x-b[1])<2.4
}
// Only a new, moving packet can make a rider eligible. No parked skiers or
// last-known pose over a reconnect can bank points. All histories are capped.
export function createFriendGames(){
  let round=0,game=null,serial=0,lastTick=0,trail=[],samples=new Map(),signals=new Map(),cool=new Map(),quota=new Map(),best=new Map(),bestDay=-1
  function apply({data,reply:r,now:t}){
    if(!r?.players)return {}
    if(round!==r.round){round=r.round;game=null;signals.clear();cool.clear();quota.clear();samples.clear();trail=[];lastTick=0}
    const today=Math.floor(t/day)
    if(today!==bestDay){best.clear();bestDay=today;if(game)game.best=0}
    const free=!r.course.open&&r.course.mode==='free',op=data.op
    const members=r.players.filter(p=>p.active)
    if(gameOp(op)){
      refuse(free&&data.round===round,'Choose the current Free ride first.')
      if(op==='signal'){
        refuse(own(signalNames,data.kind),'Choose a quick signal.')
        refuse(r.starts&&t>=r.starts&&members.some(p=>p.slot===r.self&&!p.result),'Signal while skiing.')
        refuse(!cool.has(r.self)||t-cool.get(r.self)>=4000,'Give your friend a moment before signalling again.')
        const recent=(quota.get(r.self)||[]).filter(at=>at>t-60000)
        refuse(recent.length<6,'Six signals per minute. Try again shortly.')
        quota.set(r.self,[...recent,t]);cool.set(r.self,t)
        signals.set(r.self,{slot:r.self,kind:data.kind,at:t,id:++serial})
      }else{
        refuse(r.host,'Only the host chooses a game.')
        if(data.kind==='off'){game=null;trail=[];samples.clear()}else{
        refuse(own(gameNames,data.kind),'Choose a listed game.')
        refuse(members.length>=2&&members.every(p=>!p.result),'You need two riders who have not finished.')
        refuse(!r.starts||!game||game.phase==='done','Finish this game first.')
        refuse(data.kind!=='team'||!r.starts||members.every(p=>(p.pose?.[2]||0)<12),'Choose Team run at the start of a piste.')
        // Sorted stable slots: host is always the designated leader.
        const slots=[...members].sort((a,b)=>Number(b.host)-Number(a.host)||a.slot.localeCompare(b.slot)).map(p=>p.slot)
        const key=JSON.stringify([r.course.n,r.course.r,r.course.day||'',r.course.tuning,slots.length])
        game={kind:data.kind,phase:r.starts?'go':'ready',start:r.starts?Math.max(r.starts,t):0,slots,earned:0,held:false,total:0,best:best.get(key)||0,reason:'',key}
        lastTick=game.start;trail=[];samples.clear()
        }
      }
    }
    if(!free)return {}
    for(const [id,s] of signals)if(t-s.at>=signalLife||!r.players.some(p=>p.slot===id&&p.active))signals.delete(id)
    for(const id of cool.keys())if(!r.players.some(p=>p.slot===id)){cool.delete(id);quota.delete(id)}
    if(game&&game.phase!=='done'){
      if(game.phase==='ready'&&r.starts){game.phase='go';game.start=r.starts;lastTick=game.start}
      const people=game.slots.map(s=>r.players.find(p=>p.slot===s))
      const finish=why=>{game.phase='done';game.held=false;game.reason=why}
      if((op==='regroup'||op==='liftBoard')&&game.phase==='go'&&game.slots.includes(r.self))finish('moved')
      else if(people.some(p=>!p||!p.active))finish('left')
      else if(r.starts&&t>=game.start){
        if(game.kind==='team'){
          if(people.every(p=>p.result)){
            game.total=people.reduce((n,p)=>n+Math.round(p.result.time*1000),0)
            game.best=Math.min(best.get(game.key)??Infinity,game.total)
            if(best.size>=128&&!best.has(game.key))best.delete(best.keys().next().value)
            best.set(game.key,game.best);finish('finish')
          }
        }else{
          for(const p of people){
            const a=p.pose,old=samples.get(p.slot)
            if(!a||old&&a[0]===old.p[0])continue
            const moving=!!old&&a[2]-old.p[2]>.025&&a[2]-old.p[2]<32&&a[5]>=1&&a[0]>old.p[0]
            samples.set(p.slot,{t,p:[...a],moving})
            if(p.host){
              if(old&&(!moving||a[2]<old.p[2]))trail=[]
              trail.push([a[2],a[1]]);if(trail.length>64)trail.shift()
            }
          }
          const current=game.slots.map(s=>samples.get(s))
          const end=game.start+seconds*1000,until=Math.min(t,end)
          const on=current.every(p=>p&&p.moving&&t-p.t<=900)&&current.slice(1).every(p=>matches(game.kind,trail,current[0],p))
          if(game.held&&on)game.earned+=Math.min(650,Math.max(0,until-lastTick))
          lastTick=until;game.held=on
          if(t>=end||people.some(p=>p.result))finish('finish')
        }
      }
    }
    const view=game&&{kind:game.kind,phase:game.phase,start:game.start,slots:[...game.slots],earned:Math.floor(game.earned),held:game.held,total:game.total,best:game.best,reason:game.reason}
    return {games:{game:view,signals:[...signals.values()].map(s=>({...s}))}}
  }
  return {apply}
}
// Guests reconstruct bounded values. No host-controlled labels, markup,
// functions, audio frequencies or save payloads survive this boundary.
export function checkedGames(raw,room){
  const x=raw.games
  if(x==null)return {}
  const ok=b=>{if(!b)throw Error('Invalid friend games update.')}
  ok(room.course.mode==='free'&&typeof x==='object'&&Array.isArray(x.signals)&&x.signals.length<=maxRiders)
  const signals=x.signals.map(s=>{
    ok(s&&room.players.some(p=>p.slot===s.slot)&&own(signalNames,s.kind)&&int(s.at,Math.max(0,room.clock-signalLife),room.clock)&&int(s.id,1,1e9))
    return {slot:s.slot,kind:s.kind,at:s.at,id:s.id}
  })
  ok(new Set(signals.map(s=>s.slot)).size===signals.length)
  let game=null
  const g=x.game
  if(g!==null){
    ok(g&&own(gameNames,g.kind)&&['ready','go','done'].includes(g.phase)&&int(g.start,0,room.clock+15000)&&Array.isArray(g.slots)&&g.slots.length>=2&&g.slots.length<=maxRiders&&g.slots.every(slot)&&new Set(g.slots).size===g.slots.length&&g.slots[0]===room.players.find(p=>p.host)?.slot&&int(g.earned,0,seconds*1000)&&typeof g.held==='boolean'&&int(g.total,0,6e8)&&int(g.best,0,6e8)&&['','left','moved','finish'].includes(g.reason))
    ok(g.phase==='done'?g.reason!==''&&!g.held:g.reason===''&&g.slots.every(s=>room.players.some(p=>p.slot===s&&p.active)))
    ok(g.phase!=='ready'||!g.start&&!room.starts)
    ok(g.phase!=='go'||room.starts&&g.start>=room.starts)
    ok(g.kind==='team'?!g.held&&!g.earned:!g.total&&!g.best)
    ok(!g.total||g.phase==='done'&&g.reason==='finish'&&g.best<=g.total)
    game={kind:g.kind,phase:g.phase,start:g.start,slots:[...g.slots],earned:g.earned,held:g.held,total:g.total,best:g.best,reason:g.reason}
  }
  return {games:{game,signals}}
}

export const gamesFeature={ops:['gameStart','signal'],create:()=>createFriendGames().apply,check:checkedGames}
