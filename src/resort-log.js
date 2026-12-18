import {mountains} from './trails.js'

// A small playtest record for the person writing the story. Exporting
// never includes a real name, invite code, connection ticket, or identifier.
export function teamLog(room,events){
  const p=room.resort,people=new Map()
  function nick(slot){
    if(!people.has(slot))people.set(slot,'Rider '+(people.size+1))
    return people.get(slot)
  }
  const history=[]
  for(const e of events){
    if(e.id!==history.length+1||e.id>p.eventId)throw Error('Incomplete resort log.')
    const row={id:e.id,type:e.type,day:e.day,round:e.round,n:e.n,r:e.r,
      mountain:mountains[e.n].name,piste:mountains[e.n].runs[e.r][0],by:e.by?nick(e.by.slot):null}
    for(const key of ['role','roles','project','cost','bonus','stars','success','credits','served','choice','powder','weather','night','park','kind','need','well','trouble']){
      if(e[key]!==undefined)row[key]=e[key]
    }
    if(e.voters)row.voters=e.voters.map(nick)
    if(e.helpers)row.helpers=e.helpers.map(nick)
    history.push(row)
  }
  if(history.length!==p.eventId)throw Error('Incomplete resort log.')
  const {day,opened,credits,stars,counts,built,today}=p
  return {format:'AlpineWorld co-op playtest',version:1,through:p.eventId,
    resort:{day,opened,credits,stars,counts,built,today},events:history}
}
export async function downloadTeamLog(session,trigger,toast){
  if(!session?.room?.resort||!trigger||trigger.disabled)return
  trigger.disabled=true
  try{
    const room=session.room
    const events=await session.history(room)
    if(session.closed||!trigger.isConnected)return
    const report=teamLog(room,events)
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
    const link=document.createElement('a')
    link.href=url
    link.download='AlpineWorld-Team-Log.json'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
    toast('Team log prepared without nicknames or room codes.')
  }catch{
    toast('The full log could not be loaded. Try downloading it again.')
  }finally{trigger.disabled=false}
}
