// Invitation payloads contain catalogue identifiers, never remote geometry or scores.
import {challengeSites} from './tarnholt-challenges.js'
const site=id=>typeof id==='string'&&challengeSites().find(s=>s.id===id)
const wait=(v,msg)=>{if(!v)throw Object.assign(Error(msg),{tag:'wait',status:409})}
const ops=['poleOffer','poleAccept','poleCancel']
export const openFeature={ops,create(){
 let round=0,seq=0,p=null
 return ({data,reply:r,now})=>{
   if(round!==r.round||r.course.open!=='tarnholt'){round=r.round;p=null}
   if(p&&(p.until<now||p.joined.some(k=>!r.players.some(q=>q.slot===k&&q.active))))p=null
   if(ops.includes(data.op)){
     wait(r.course.open==='tarnholt'&&r.starts&&now>=r.starts,'Start skiing together on Tarnholt first.')
     if(data.op==='poleOffer'){
       const s=site(data.id),me=r.players.find(q=>q.slot===r.self)
       wait(s,'Choose a marked challenge pole.')
       wait(!p||p.from===r.self&&!p.go,'Another invitation is already open.')
       wait(me.pose&&Math.hypot(s.start.x-me.pose[1],s.start.d-me.pose[2])<30,'Stop at the challenge pole, then invite a friend.')
       p={key:++seq,id:s.id,from:r.self,joined:[r.self],go:0,until:now+45000}
     }else{
       wait(p&&data.key===p.key,'That invitation has ended.')
       if(data.op==='poleCancel'){wait(p.from===r.self&&!p.go,'This invitation has changed.');p=null}
       else{
         wait(!p.go||now<p.go,'That challenge already started.')
         if(!p.joined.includes(r.self))p.joined.push(r.self)
         if(p.joined.length>=2&&!p.go){p.go=now+4500;p.until=p.go+6500}
       }
     }
   }
   return p?{pole:{...p,joined:[...p.joined]}}:{}
 }
},check(raw,r){
 if(raw.pole===undefined)return {}
 const p=raw.pole,member=k=>r.players.some(q=>q.slot===k)
 if(r.course.open!=='tarnholt'||!r.starts||!p||!site(p.id)||!Number.isSafeInteger(p.key)||p.key<1||!member(p.from)||!Array.isArray(p.joined)||!p.joined.includes(p.from)||new Set(p.joined).size!==p.joined.length||!p.joined.every(member)||!Number.isSafeInteger(p.until)||p.until<r.clock||p.until>r.clock+45000||!Number.isSafeInteger(p.go)||(p.go===0?p.joined.length!==1:p.joined.length<2||p.go>r.clock+4500||p.until!==p.go+6500))throw Error('Invalid challenge invitation.')
 return {pole:{key:p.key,id:p.id,from:p.from,joined:[...p.joined],go:p.go,until:p.until}}
}}

