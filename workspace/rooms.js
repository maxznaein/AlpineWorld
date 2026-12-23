// The race rules live in one place, also used by offline WebRTC hosts.
// The workspace remains backed by D1, with the same normalized tables, private
// tickets, host election and room lifetimes. No migration or new service.
import {demand,first,statement as sql} from './common.js'
import {roomTransition} from '../src/room-rules.js'
export {profile,snapshot} from '../src/room-rules.js'
import {validCode,protocol} from '../src/race-protocol.js'

const fields=['user_id','slot','ticket','alias','gear','joined','ping','ready','seq','pose','result']
const fieldList=fields.join(',')
const pack=`(SELECT json_group_array(json_array(${fieldList})) FROM
  (SELECT ${fieldList} FROM racers WHERE room=race_rooms.code ORDER BY user_id))`
const values=r=>fields.map(k=>r[k])
function put(db,code,r){
  // Every preceding guarded write in the batch changes exactly one row on
  // success. Failed compare-and-swap therefore suppresses every later write.
  return sql(db,`INSERT INTO racers(room,${fieldList}) SELECT ${fields.map(()=>'?').join(',')},? WHERE changes()=1
    ON CONFLICT(room,user_id) DO UPDATE SET ${fields.slice(1).map(k=>k+'=excluded.'+k).join(',')}`,code,...values(r))
}
export async function manageRoom(db,actor,p,now=Date.now()){
  demand(p?.protocol===protocol,'Reload AlpineWorld to get the latest online version.',409,'upgrade')
  if(p.op==='create'){
    for(let i=0;i<5;i++){
      const {state:s,reply}=roomTransition(null,actor,p,now)
      const res=await db.batch([
        sql(db,'DELETE FROM race_rooms WHERE expires<?',now),
        sql(db,`INSERT INTO race_rooms(code,course,host_id,created,expires)
          SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM resort_rooms WHERE code=?)
          ON CONFLICT(code) DO NOTHING`,s.code,s.course,s.host_id,s.created,s.expires,s.code),
        put(db,s.code,s.people[0])
      ])
      if(res[1].meta.changes===1)return reply
    }
  }else{
    demand(validCode(p.code),'Enter the six-character room code.')
    for(let i=0;i<8;i++){
      const head=await first(db,`SELECT race_rooms.*, ${pack} AS seats FROM race_rooms WHERE code=?`,p.code)
      const rows=head?JSON.parse(head.seats):[]
      const old=head?{...head,people:rows.map(row=>Object.fromEntries(fields.map((k,j)=>[k,row[j]])))}:null
      const {state:s,reply}=roomTransition(old,actor,p,now)
      if(s===old)return reply
      const guard=` WHERE code=? AND course=? AND host_id=? AND round=? AND starts=? AND created=? AND expires=? AND ${pack}=?`
      const args=[head.code,head.course,head.host_id,head.round,head.starts,head.created,head.expires,head.seats]
      // Two API workers can overlap. Only commit against exactly the head and
      // six-or-fewer seats read above; retry with fresh state on a collision.
      const cmds=s?[sql(db,'UPDATE race_rooms SET host_id=?,round=?,starts=?'+guard,s.host_id,s.round,s.starts,...args)]:
        [sql(db,'DELETE FROM race_rooms'+guard,...args),sql(db,'DELETE FROM racers WHERE room=? AND changes()=1',p.code)]
      if(s){
        for(const before of old.people){
          if(!s.people.some(r=>r.user_id===before.user_id))cmds.push(sql(db,'DELETE FROM racers WHERE room=? AND user_id=? AND changes()=1',p.code,before.user_id))
        }
        for(const r of s.people){
          const before=old.people.find(v=>v.user_id===r.user_id)
          if(!before||fields.some(k=>before[k]!==r[k]))cmds.push(put(db,p.code,r))
        }
      }
      if((await db.batch(cmds))[0].meta.changes===1)return reply
    }
  }
  demand(false,'Someone else just updated this room. Try again.',409,'busy')
}
