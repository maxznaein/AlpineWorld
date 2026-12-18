// Economy, work and membership have a revision. A separate per-rider row
// handles motion, so fast players cannot undo slow changes to the lodge.
import {demand,rows,statement as sql,validSeq} from './common.js'
import {protocol,validCode} from '../src/race-protocol.js'
import {resortLifetime} from '../src/resort.js'
import {record} from './resort-ledger.js'
import {create,join,appoint,move,action,stateFor,onDuty,appendEvents} from './resort-actions.js'
export {isResort} from './resort-actions.js'

const lost='Reconnect to this resort with its code.'
const expired='This resort has expired or its code is incorrect.'
const dayMs=86400000

export async function manageResort(db,actor,p,now=Date.now()){
  demand(p.protocol===protocol,'Reload AlpineWorld to use co-op.',409,'upgrade')
  const code=p.code
  if(p.op==='create')return create(db,actor,p,now)
  demand(validCode(code),'Enter the six-character room code.')
  for(let attempt=0;attempt<7;attempt++){
    const [head,tracks]=await db.batch([
      sql(db,'SELECT revision,expires,state FROM resort_rooms WHERE code=? AND expires>?',code,now),
      sql(db,'SELECT * FROM resort_positions WHERE room=?',code)
    ])
    const recordRow=head.results[0]
    demand(recordRow,expired,404,'room')
    const s=JSON.parse(recordRow.state)
    const positions=new Map(tracks.results.map(t=>[t.slot,t]))
    const events=[]
    const me=p.op==='join'?join(s,positions,actor,p,events,now):s.people.find(m=>m.uid===actor.id&&m.ticket===p.ticket)
    // A closed tab and a pending join can both deliver a final leave.
    // A stale connection must not remove the rider's newer seat.
    if(p.op==='leave'&&!me)return {left:true}
    demand(me,lost,409,'lost')
    if(p.op==='history'){
      demand(validSeq(p.after),'Choose a valid event number.')
      const entries=await rows(db,'SELECT entry FROM resort_events WHERE room=? AND id>? AND id<=? ORDER BY id LIMIT 50',
        code,p.after,s.progress.eventId)
      return {schema:1,through:s.progress.eventId,events:entries.map(t=>JSON.parse(t.entry))}
    }
    const leaving=p.op==='leave'
    if(!leaving&&p.op!=='join')demand(validSeq(p.seq)&&validSeq(p.round),'Invalid shift update.')
    if(leaving){
      s.people=s.people.filter(m=>m!==me)
      record(s,events,'member_left',me,now)
    }
    me.seen=now
    const live=onDuty(s,positions,now)
    const changedLeader=appoint(s,live)
    const last=positions.get(me.slot)
    const wasCurrent=last?.round===s.round
    let motion=null
    if(!leaving&&p.op!=='join'&&p.round===s.round){
      if(p.op==='move')motion=move(s,me,p,last,events,now)
      else if(p.op!=='pulse')action(s,me,live,p,events,now)
    }
    // Heartbeats can refresh a dormant resort without rewriting the
    // snapshot on each movement. Returning users get a new private ticket.
    const update=changedLeader||events.length>0||!['move','pulse'].includes(p.op)||recordRow.expires-now<resortLifetime-dayMs
    const expires=update?now+resortLifetime:recordRow.expires
    const rev=recordRow.revision
    const commands=[]
    if(update){
      commands.push(sql(db,'UPDATE resort_rooms SET state=?,revision=revision+1,expires=? WHERE code=? AND revision=?',
        JSON.stringify(s),expires,code,rev),...appendEvents(db,code,events))
    }
    if(!leaving){
      const sameRound=wasCurrent&&last.round===s.round
      const seq=motion?p.seq:sameRound?last.seq:0
      const movement=motion?JSON.stringify(motion):sameRound?last.movement:null
      const condition=update?'changes()=1':'EXISTS(SELECT 1 FROM resort_rooms WHERE code=? AND revision=?)'
      commands.push(sql(db,`INSERT INTO resort_positions(room,slot,round,seq,ping,movement)
        SELECT ?,?,?,?,?,? WHERE ${condition}
        ON CONFLICT(room,slot) DO UPDATE SET
          round=excluded.round,ping=MAX(excluded.ping,resort_positions.ping),
          seq=CASE WHEN excluded.round>resort_positions.round THEN excluded.seq ELSE MAX(excluded.seq,resort_positions.seq) END,
          movement=CASE WHEN excluded.round>resort_positions.round OR excluded.seq>resort_positions.seq
            THEN excluded.movement ELSE resort_positions.movement END`,
        code,me.slot,s.round,seq,now,movement,...(update?[]:[code,rev])))
      positions.set(me.slot,{round:s.round,seq,ping:now,movement})
    }
    if(leaving||p.op==='join'){
      const keep=s.people.map(m=>m.slot)
      const keepSQL=keep.length?' AND slot NOT IN ('+keep.map(()=>'?').join(',')+')':''
      commands.push(sql(db,'DELETE FROM resort_positions WHERE changes()=1 AND room=?'+keepSQL,code,...keep))
    }
    const result=await db.batch(commands)
    if(!result[0].meta.changes)continue
    return leaving?{left:true}:stateFor(s,positions,me,code,now,expires)
  }
  demand(false,'Someone else just updated this resort. Try again.',409,'busy')
}
