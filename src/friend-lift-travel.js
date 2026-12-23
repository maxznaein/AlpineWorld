// UI + rendering adapter for the private peer session. No writes to a pass,
// profile or leaderboard. Even a reconnect halfway up uses the host clock.
import {createFriendLiftView} from './friend-lift-view.js'
import {liftOverlay} from './friend-lift-ui.js'
export function sharedLiftTravel({current,embark,restore,tell}){
  let trip=null,last=0,quiet=null
  const panel=liftOverlay()
  function clear(){
    trip?.visual.dispose();trip=null;quiet=null;panel.remove()
  }
  // Room updates and scene loading are separate: a gondola exists on both
  // mountains. Never board, unload or draw the other map's line in between.
  const onCourse=(r,c)=>r.course.open?c?.map?.id===r.course.open:!c?.open
  function show(s,force=false){
    const q=current()
    if(!s?.transport||!s.room||q.busy)return
    if(!onCourse(s.room,q.c)){panel.remove();return}
    const now=Date.now()+s.clock
    if(!force&&now-last<130)return
    last=now;panel.show({...q,room:s.room,now})
  }
  function sync(s){
    if(!s?.transport)return
    const r=s.room,q=current(),lift=r.friendLift
    if(!onCourse(r,q.c)){clear();return}
    if(trip&&(r.round!==trip.round||r.course.mode!=='free')){clear();return}
    if(trip&&r.liftExit?.id===trip.id){
      const t=trip;quiet={id:t.id,round:t.round};t.visual.dispose();trip=null
      restore({kind:t.kind,seat:r.liftExit.seat,time:t.time+(t.until-t.started)/1000})
    }else if(trip&&(!lift||!lift.seats.includes(r.self))&&!trip.pending){
      const t=trip;t.visual.dispose();trip=null;restore(null,t.resume)
    }
    if(lift?.started&&lift.seats.includes(r.self)&&!trip&&!(quiet?.id===lift.id&&quiet.round===r.round)&&!q.busy&&['ride','finish'].includes(q.screen)){
      const time=q.rider?.time??0;embark()
      trip={...lift,time,resume:q.screen,visual:createFriendLiftView(q.world,r,lift),pending:false,retry:0}
    }
    show(s,true)
  }
  function frame(s,dt){
    if(!s?.transport)return false
    show(s)
    if(!trip)return false
    const t=trip,now=Date.now()+s.clock
    t.visual.frame(dt,now)
    if(now>=t.until&&!t.pending&&now>t.retry){
      t.pending=true;t.retry=now+1000
      s.send('liftUnload',{rideId:t.id}).catch(e=>{
        if(trip===t&&now-t.until>3000)tell(e.tag?e.message:'Waiting for the host to confirm arrival.')
      }).finally(()=>t.pending=false)
    }
    return true
  }
  function action(s,key,kind){
    if(!s?.transport||!['together-board','together-cancel'].includes(key))return false
    if(s.room.course.mode!=='free'||!onCourse(s.room,current().c))return true
    const q=key==='together-board'?['liftBoard',{kind}]:['liftCancel',{rideId:s.room.friendLift?.id}]
    s.send(...q).catch(e=>tell(e.tag?e.message:'Could not reach the lift. Try again.'));return true
  }
  return {sync,frame,action,clear,get aboard(){return !!trip},
    queued(s){const l=s?.transport&&s.room?.friendLift;return !!(l&&!l.started&&l.seats.includes(s.room.self))}
  }
}
