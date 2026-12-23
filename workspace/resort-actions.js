// Public resort snapshots contain a random rider slot, never another
// workspace member's sign-in identifier or private connection details.
import {demand,first,statement as sql,token} from './common.js'
import {profile,snapshot} from './rooms.js'
import {activeMs,maxRiders,validCode,validPose,validSong,decodeState} from '../src/race-protocol.js'
import {resortLifetime,duties,roles,messages,cleanWork,reportWork,shiftPay,troubles} from '../src/resort.js'
import {startLedger,shiftCourse,record,settle,ballot,publicProgress,brief,toll,trouble} from './resort-ledger.js'

const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
function openRole(s){
  const free=duties.filter(role=>!s.people.some(m=>m.role===role)&&!s.paid.includes(role))
  return free.find(role=>!s.progress.today.includes(role))||free[0]||null
}
function enlist(s,actor,who,now){
  const m={...who,gear:JSON.parse(who.gear),uid:actor.id,ready:false,
    role:openRole(s),playing:false,begin:0,seen:now,result:null,vote:null,
    radio:null,shifts:0,earned:0}
  s.people.push(m)
  return m
}
export function onDuty(s,pos,now,within=activeMs){
  return s.people.filter(m=>Math.max(m.seen,pos.get(m.slot)?.ping||0)>=now-within)
}
// A locked phone or a switched-away tab stops pinging. It is off duty after
// activeMs, but its seat and its shift are kept this long for its return.
const seatMs=180000
export function appoint(s,live){
  if(live.some(m=>m.slot===s.leader))return false
  const m=live[0]
  s.leader=m?.slot||null
  if(m&&!s.starts)m.ready=true
  return true
}
function nextShift(s,events,actor,now){
  record(s,events,'shift_ended',actor,now,{served:[...s.progress.today],...toll(s)})
  if(s.progress.opened===s.progress.day){
    s.progress.day++
    s.progress.today=[]
  }
  s.starts=0;s.round++;s.seed=seed();s.paid=[]
  s.course=shiftCourse(s)
  for(const m of s.people){
    m.playing=false;m.ready=m.slot===s.leader;m.begin=0
    m.vote=null;m.radio=null;m.result=null;m.lapped=false
    if(!m.role||s.progress.today.includes(m.role))m.role=openRole(s)||m.role
  }
  record(s,events,'lodge_opened',null,now)
  trouble(s,events,now)
}
export function stateFor(s,positions,self,code,now,expires){
  const live=onDuty(s,positions,now),own=positions.get(self.slot)
  return {code,clock:now,expires,ticket:self.ticket,host:s.leader===self.slot,
    self:self.slot,round:s.round,starts:self.begin||s.starts,waiting:!!s.starts&&!self.playing,
    course:s.course,resort:publicProgress(s),seq:own?.round===s.round?own.seq:0,
    players:s.people.map(m=>{
      const t=positions.get(m.slot)
      // A fast-quad lap starts again from the top: the last lap's finish is not where the rider is.
      const motion=t?.round===s.round&&t.movement?JSON.parse(t.movement):null,cur=motion&&(motion.lap||0)===(m.lap||0)?motion:null
      return {slot:m.slot,alias:m.alias,gear:m.gear,role:m.role,ready:m.ready,
        host:m.slot===s.leader,active:live.includes(m),playing:m.playing,
        pose:cur?.pose||null,work:cur?.work||null,song:m.result?null:cur?.song??null,result:m.result,
        shifts:m.shifts,earned:m.earned,vote:m.vote,stars:m.stars||0,fixes:m.fixes||0,lapped:!!m.lapped,lap:m.lap||0,
        radio:m.radio&&now-m.radio.at<7500?m.radio:null}
    })}
}
// D1 batch runs as a transaction. Only append an event after a successful
// revision change or a previous append in this batch.
export function appendEvents(db,code,events){
  return events.map(e=>sql(db,'INSERT INTO resort_events(room,id,entry) SELECT ?,?,? WHERE changes()=1',
    code,e.id,JSON.stringify(e)))
}
export async function isResort(db,code){
  return validCode(code)&&!!await first(db,'SELECT 1 FROM resort_rooms WHERE code=?',code)
}
export async function create(db,actor,input,now){
  const who=profile(actor,input),base=snapshot({...input.course,mode:'free'})
  const s={base,round:1,starts:0,people:[],seed:seed(),paid:[],progress:startLedger()}
  s.course=shiftCourse(s)
  const lead=enlist(s,actor,who,now)
  s.leader=lead.slot;lead.ready=true
  const expires=now+resortLifetime,events=[]
  record(s,events,'resort_created',lead,now)
  for(let i=0;i<4;i++){
    const code=token(6)
    const results=await db.batch([
      sql(db,'DELETE FROM resort_rooms WHERE expires<=?',now),
      sql(db,`INSERT OR IGNORE INTO resort_rooms(code,expires,state)
        SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM race_rooms WHERE code=?)`,code,expires,JSON.stringify(s),code),
      ...appendEvents(db,code,events)
    ])
    if(results[1].meta.changes===1)return stateFor(s,new Map(),lead,code,now,expires)
  }
  demand(false,'Could not create a code. Try again.',503,'busy')
}
function checkFinish(s,me,pose,work,now){
  const c=s.course
  // The snowcat starts a kilometre above the base, so the floor on time is for that distance.
  demand(pose.d>=c.length&&pose.time>=Math.min(c.length,1000)/43&&pose.time*1000<=now-me.begin+2500,
    'Reach the base before checking in.',409,'finish')
  const t=s.progress.trouble,stopped=t?.kind==='lift'&&!troubles.lift.need.includes(me.role)
  return shiftPay(reportWork(me.role,s.seed,work,s.progress.built),{night:c.night,park:c.park,stopped},pose.points)
}
export function move(s,me,p,previous,events,now){
  if(!me.playing||!s.starts||me.result||now<me.begin||p.seq<=(previous?.round===s.round?previous.seq:0))return null
  demand(validPose(p.pose,s.course.length),'Invalid rider position.')
  demand(validSong(p.song),'Unknown song.')
  const pose=decodeState(p.pose)
  const work=cleanWork(p.work,me.role,pose,s.course.length)
  demand(work,'Invalid job report.')
  // A second job on the fast quad starts again from the top.
  const last=previous?.round===s.round&&previous.movement?JSON.parse(previous.movement):null
  if(last&&(last.lap||0)===(me.lap||0)){
    demand(pose.d+.01>=last.pose[2]&&pose.time+.01>=last.pose[0],'Reconnect to the latest saved position.',409,'lost')
  }
  if(p.finish){
    const result=checkFinish(s,me,pose,work,now)
    settle(s,events,me,result,now)
    if(result.success)s.paid.push(me.role)
  }
  return {pose:p.pose,work,...(me.lap?{lap:me.lap}:{}),...(p.song==null?{}:{song:p.song})}
}
export function join(s,positions,actor,p,events,now){
  const who=profile(actor,p)
  let me=s.people.find(m=>m.uid===actor.id)
  const live=onDuty(s,positions,now),held=onDuty(s,positions,now,seatMs)
  if(!me&&s.starts&&!held.length)nextShift(s,events,null,now)
  if(me){
    me.ticket=who.ticket;me.seen=now
    if(!s.starts){me.gear=JSON.parse(who.gear);me.alias=who.alias}
    return me
  }
  if(s.people.length>=maxRiders){
    const away=s.people.find(m=>!held.includes(m))
    demand(away,'All six crew places are in use.',409,'locked')
    s.people=s.people.filter(m=>m!==away)
  }
  me=enlist(s,actor,who,now)
  record(s,events,'member_joined',me,now)
  return me
}
export function action(s,me,live,p,events,now){
  const leading=s.leader===me.slot
  switch(p.op){
    case 'role':{
      demand(!me.playing&&typeof p.role==='string'&&Object.hasOwn(roles,p.role),'Choose a job at the lodge.')
      // Re-selecting the current tile changes nothing; only a new job asks
      // a ready crew member to review and ready up again.
      if(me.role===p.role)break
      const other=s.people.find(m=>m!==me&&m.role===p.role)
      demand(!s.paid.includes(p.role)&&(!other||!live.includes(other)&&!s.starts),
        'Another rider has this job. Choose a free one.',409,'taken')
      if(other){other.role=me.role;other.ready=false}
      me.role=p.role;me.ready=leading
      break
    }
    case 'ready':
      demand(!s.starts,'This shift already started.',409,'wait')
      me.ready=p.ready===true
      break
    case 'start':
      demand(leading&&!s.starts&&live.every(m=>m.ready&&m.role),'Wait for everyone to choose a job and get ready.',409,'wait')
      s.starts=now+5350
      for(const m of s.people){m.playing=live.includes(m);m.begin=m.playing?s.starts:0;m.vote=null}
      record(s,events,'shift_started',me,now,{roles:live.map(m=>m.role),seed:s.seed,powder:s.course.tuning.powder,weather:s.course.weather,night:!!s.course.night,park:!!s.course.park})
      break
    case 'drop':
      demand(s.starts&&!me.playing&&me.role&&!me.result,'Wait for the next shift.',409,'wait')
      me.playing=true;me.begin=now+4000;me.ready=true
      record(s,events,'joined_shift',me,now,{role:me.role})
      break
    case 'abandon':
      demand(me.playing&&s.starts,'There is no active assignment.')
      settle(s,events,me,{success:false,stars:0,credits:0,role:me.role,detail:'Back at the lodge'},now)
      break
    case 'rematch':
      demand(leading&&s.starts&&live.every(m=>!m.playing||m.result),'Wait for the crew to return to base.',409,'wait')
      nextShift(s,events,me,now)
      break
    case 'vote':
      demand(p.project===null||typeof p.project==='string','Invalid project.')
      ballot(s,events,me,live,p.project,now)
      break
    case 'say':
      demand(Number.isInteger(p.line)&&messages[p.line],'Choose a radio message.')
      demand(!me.radio||now-me.radio.at>=1500,'Wait a moment before using the radio.',429,'slow')
      me.radio={line:p.line,at:now}
      break
    // Rules 2. The lead sets the next shift: under the floodlights, on the park line.
    case 'plan':{
      const b=s.progress.built
      demand(leading&&!s.starts,'The lead plans the shift at the lodge.',409,'wait')
      demand(typeof p.night==='boolean'&&typeof p.park==='boolean','Invalid shift plan.')
      demand((!p.night||b.includes('lights'))&&(!p.park||b.includes('park')),'Build it first.',409,'built')
      s.plan={night:p.night,park:p.park}
      s.course=shiftCourse(s)
      break
    }
    // With the fast quad a rider back at base rides up for a second job.
    case 'again':{
      demand(s.progress.built.includes('quad'),'Build the fast quad first.',409,'built')
      demand(s.starts&&me.playing&&me.result&&!me.lapped,'Finish your job first. One more lap a shift.',409,'wait')
      demand(typeof p.role==='string'&&Object.hasOwn(roles,p.role)&&!s.paid.includes(p.role),'Choose a job nobody has done this shift.')
      const other=s.people.find(m=>m!==me&&m.role===p.role)
      demand(!other||!other.playing&&!live.includes(other),'Another rider has this job. Choose a free one.',409,'taken')
      if(other)other.role=null
      me.role=p.role;me.result=null;me.playing=false;me.ready=true;me.lapped=true;me.lap=(me.lap||0)+1
      break
    }
    case 'choice':{
      const card=brief(s)
      demand(leading&&!s.starts&&card&&p.revision===card.revision&&card.choices.some(c=>c.id===p.choice),
        'That choice is no longer available.',409,'conflict')
      record(s,events,'story_choice',me,now,{choice:p.choice})
      break
    }
    default:demand(false,'Unsupported resort action.')
  }
}
