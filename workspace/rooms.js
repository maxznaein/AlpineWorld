import {demand,first,statement as sql,token,str,validSeq} from './common.js'
import {maxRiders,activeMs,validPose,validCode,gearKeys,protocol} from '../src/race-protocol.js'
import {modes,settingsFor,validCourse} from '../src/config.js'
import {makeCourse,mountains} from '../src/trails.js'
import {penalty} from '../src/physics.js'

const lifetime=3*60*60*1000
// A phone that is locked or switched away stops pinging. Its seat waits
// this long in the lobby before a newcomer may take it.
const seatMs=180000
const noRoom='This room has expired or the code is incorrect.'
const lost='This racer joined on another device or left the room.'
const lobbyOnly='This race has already started. Join the next round.'
function validateGear(raw){
  demand(raw&&typeof raw.board==='boolean'&&raw.look,'Choose skis or a snowboard.')
  const look={}
  for(const k of gearKeys){
    const i=raw.look[k]
    demand(Number.isInteger(i)&&i>=0&&i<(k==='jacket'?8:6),'Invalid rider colours.')
    look[k]=i
  }
  return {board:raw.board,look}
}
export function snapshot(input){
  demand(input&&Number.isInteger(input.n)&&Number.isInteger(input.r)&&validCourse(input.n+'-'+input.r)&&Object.hasOwn(modes,input.mode),'Select a piste and race type.')
  const {n,r,mode}=input
  const tuning=settingsFor(mountains[n],input.tuning)
  const course=makeCourse(n,r,tuning,mode)
  return {n,r,mode,tuning,length:course.length,gates:course.gates.length}
}
export function profile(actor,incoming){
  const alias=str(incoming.alias||actor.label,21)
  demand(!/[\u0000-\u001F\u007F<>@]/.test(alias),'Use a short rider name without email addresses or symbols.')
  return {alias,gear:JSON.stringify(validateGear(incoming.gear)),slot:token(8),ticket:token(17)}
}
function currentHost(db,code,now){
  return sql(db,`UPDATE race_rooms SET host_id=COALESCE((SELECT user_id FROM racers WHERE room=? AND ping>=? ORDER BY joined,slot LIMIT 1),host_id)
    WHERE code=? AND NOT EXISTS(SELECT 1 FROM racers WHERE room=? AND user_id=race_rooms.host_id AND ping>=?)`,code,now-activeMs,code,code,now-activeMs)
}
const readRoom=`SELECT m.course,m.round,m.starts,m.created,m.expires,
  p.slot,p.alias,p.gear,p.ready,p.pose,p.result,p.ping,p.seq,p.user_id=m.host_id AS host,p.user_id=? AS self,p.ticket=? AS verified
  FROM race_rooms m JOIN racers p ON p.room=m.code
  WHERE m.code=? AND m.expires>? AND (p.ping>=? OR p.result IS NOT NULL OR p.user_id=?)
  ORDER BY p.joined,p.slot`
function publicState(entries,code,ticket,now){
  const me=entries.find(p=>p.self)
  demand(me&&me.verified,lost,409,'lost')
  const players=entries.map(p=>({
    slot:p.slot,alias:p.alias,gear:JSON.parse(p.gear),ready:!!p.ready,host:!!p.host,
    pose:p.pose?JSON.parse(p.pose):null,result:p.result?JSON.parse(p.result):null,active:now-p.ping<activeMs
  }))
  return {clock:now,code,ticket,self:me.slot,host:!!me.host,round:me.round,starts:me.starts,course:JSON.parse(me.course),players,seq:me.seq}
}
function read(db,a,code,ticket,now){return sql(db,readRoom,a.id,ticket,code,now,now-activeMs,a.id)}
function decodeFinish(p,course,now,start,stats){
  demand(p[2]>=course.length&&p[0]>=course.length/43&&p[0]*1000<=now-start+2500,'The finish has not been reached.',409,'finish')
  demand(p[17]===course.gates&&Number.isInteger(p[18])&&Number.isInteger(p[19])&&p[19]<=200000,'Invalid result.')
  const top=Number(stats?.top),air=Number(stats?.air)
  demand(top>=0&&top<=43.01&&air>=0&&air<60,'Invalid result metrics.')
  return JSON.stringify({time:p[0]+penalty*(p[17]-p[18]),gates:p[18],points:p[19],top,air})
}
export async function manageRoom(db,actor,p,now=Date.now()){
  demand(p.protocol===protocol,'Reload AlpineWorld to get the latest online version.',409,'upgrade')
  const op=p.op
  let code=p.code, ticket=p.ticket
  if(op==='create'){
    const course=JSON.stringify(snapshot(p.course))
    const who=profile(actor,p)
    code=token(6);ticket=who.ticket
    const res=await db.batch([
      sql(db,'DELETE FROM race_rooms WHERE expires<?',now),
      sql(db,'INSERT INTO race_rooms(code,course,host_id,created,expires) SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM resort_rooms WHERE code=?)',code,course,actor.id,now,now+lifetime,code),
      sql(db,'INSERT INTO racers(room,user_id,slot,ticket,alias,gear,joined,ping,ready) VALUES(?,?,?,?,?,?,?,?,1)',code,actor.id,who.slot,ticket,who.alias,who.gear,now,now),
      read(db,actor,code,ticket,now)
    ])
    return publicState(res.at(-1).results,code,ticket,now)
  }
  demand(validCode(code),'Enter the six-character room code.')
  if(op==='join'){
    const who=profile(actor,p)
    ticket=who.ticket
    const res=await db.batch([
      sql(db,'DELETE FROM racers WHERE room=? AND ping<? AND NOT EXISTS (SELECT 1 FROM race_rooms WHERE code=? AND starts>0)',code,now-seatMs,code),
      sql(db,`INSERT INTO racers(room,user_id,slot,ticket,alias,gear,joined,ping)
       SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(
         SELECT 1 FROM race_rooms WHERE code=? AND expires>? AND starts=0 AND
         (SELECT COUNT(*) FROM racers WHERE room=?)<?)
        OR EXISTS(SELECT 1 FROM racers JOIN race_rooms ON room=code WHERE room=? AND user_id=? AND expires>?)
       ON CONFLICT(room,user_id) DO UPDATE SET ticket=excluded.ticket,ping=excluded.ping,seq=0,
         alias=CASE WHEN EXISTS (SELECT 1 FROM race_rooms WHERE code=? AND starts=0) THEN excluded.alias ELSE racers.alias END,
         gear=CASE WHEN EXISTS (SELECT 1 FROM race_rooms WHERE code=? AND starts=0) THEN excluded.gear ELSE racers.gear END`,
       code,actor.id,who.slot,ticket,who.alias,who.gear,now,now,code,now,code,maxRiders,code,actor.id,now,code,code),
      currentHost(db,code,now),
      read(db,actor,code,ticket,now)
    ])
    const entries=res.at(-1).results
    demand(entries.length,noRoom,404,'room')
    if(!entries.some(q=>q.self))demand(false,entries[0].starts?lobbyOnly:'This room is full.',409,'locked')
    return publicState(entries,code,ticket,now)
  }
  demand(typeof ticket==='string'&&ticket.length===17,lost,409,'lost')
  if(op==='leave'){
    await db.batch([
      sql(db,'DELETE FROM racers WHERE room=? AND user_id=? AND ticket=?',code,actor.id,ticket),
      currentHost(db,code,now),
      sql(db,'DELETE FROM race_rooms WHERE code=? AND NOT EXISTS(SELECT 1 FROM racers WHERE room=?)',code,code)
    ])
    return {left:true}
  }
  demand(validSeq(p.seq)&&validSeq(p.round),'Invalid race update.')
  const actorWhere='room=? AND user_id=? AND ticket=?'
  const whom=[code,actor.id,ticket]
  const roundWhere=' AND EXISTS(SELECT 1 FROM race_rooms WHERE code=? AND round=? AND expires>?)'
  const which=[code,p.round,now]
  const commands=[]
  if(op==='move'){
    const m=await first(db,`SELECT m.course,m.starts,m.round,p.result FROM racers p JOIN race_rooms m ON p.room=m.code
      WHERE p.room=? AND p.user_id=? AND p.ticket=? AND m.expires>?`,...whom,now)
    demand(m,lost,409,'lost')
    const course=JSON.parse(m.course)
    if(p.round===m.round&&!m.result&&m.starts>0&&now>=m.starts){
      demand(validPose(p.pose,course.length),'Invalid rider position.')
      const finish=p.finish?decodeFinish(p.pose,course,now,m.starts,p.finish):null
      commands.push(sql(db,`UPDATE racers SET ping=?,seq=?,pose=?,result=? WHERE ${actorWhere} AND seq<? AND result IS NULL ${roundWhere}`,
        now,p.seq,JSON.stringify(p.pose),finish,...whom,p.seq,...which))
    }
  }else if(op==='ready'){
    commands.push(sql(db,`UPDATE racers SET ready=?,ping=? WHERE ${actorWhere} AND EXISTS(SELECT 1 FROM race_rooms WHERE code=? AND round=? AND starts=0 AND expires>?)`,p.ready?1:0,now,...whom,...which))
  }else if(op==='start'||op==='rematch'){
    const hostCheck='code=? AND host_id=? AND round=? AND expires>? AND EXISTS(SELECT 1 FROM racers WHERE room=? AND user_id=? AND ticket=?)'
    const hostArgs=[code,actor.id,p.round,now,...whom]
    if(op==='start'){
      commands.push(sql(db,`UPDATE race_rooms SET starts=? WHERE ${hostCheck} AND starts=0
       AND (SELECT COUNT(*) FROM racers WHERE room=? AND ping>=?)>=2
       AND NOT EXISTS (SELECT 1 FROM racers WHERE room=? AND ping>=? AND ready=0)`,now+5350,...hostArgs,code,now-activeMs,code,now-activeMs))
    }else{
      commands.push(sql(db,`UPDATE race_rooms SET starts=0,round=round+1 WHERE ${hostCheck} AND starts>0
        AND NOT EXISTS(SELECT 1 FROM racers WHERE room=? AND ping>=? AND result IS NULL)`,...hostArgs,code,now-activeMs))
      commands.push(sql(db,`UPDATE racers SET ready=(user_id=?),pose=NULL,result=NULL,seq=0
        WHERE room=? AND changes()=1 AND EXISTS (SELECT 1 FROM race_rooms WHERE code=? AND round=? AND starts=0)`,actor.id,code,code,p.round+1))
    }
  }else demand(op==='pulse','Unsupported race action.')
  if(!commands.length||op!=='move')commands.push(sql(db,`UPDATE racers SET ping=? WHERE ${actorWhere}`,now,...whom))
  if(op!=='move'||p.finish||p.seq%17===1)commands.push(currentHost(db,code,now))
  commands.push(read(db,actor,code,ticket,now))
  const res=await db.batch(commands)
  if(op==='start'||op==='rematch')demand(res[0].meta.changes===1,op==='start'?'The host can start once two or more riders are ready.':'The host can restart once all active riders finish.',409,'wait')
  return publicState(res.at(-1).results,code,ticket,now)
}
