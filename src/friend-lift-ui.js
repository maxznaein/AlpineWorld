// Drawing only direct friend-room controls. No markup supplied by a guest.
import {liftStops,nearFriendLift} from './friend-lift.js'
const names={chair:'chairlift',gondola:'gondola'}
export function liftOverlay(){
  const box=document.createElement('section')
  box.className='friend-lift-panel';box.setAttribute('aria-label','Lift with a friend')
  let old=''
  function remove(){box.remove();old=''}
  function paint(parent,text,buttons=[],deck=false){
    if(!parent){remove();return}
    const key=JSON.stringify([text,buttons,deck])
    if(box.parentNode!==parent)parent.append(box)
    if(key===old)return
    old=key;box.classList.toggle('friend-lift-deck',deck)
    let title=document.createElement('strong');title.textContent=text;box.replaceChildren(title)
    for(const [label,cmd] of buttons){
      const b=document.createElement('button');b.type='button';b.dataset.do=cmd;b.className='glass';b.textContent=label;box.append(b)
    }
  }
  return {remove,show({room:r,c,screen,rider,view,pop,now,phoneOpen}){
    const ride=r.friendLift,me=r.players.find(p=>p.slot===r.self)
    if(phoneOpen||!r.starts||now<r.starts||r.course.mode!=='free'||r.resort||!['finish','ride','lift'].includes(screen)){remove();return}
    const open=!!r.course.open
    if(open&&screen==='finish'){remove();return}
    const stops=liftStops(open?r.course:c),name=k=>stops[k]?.name||names[k]
    if(ride?.started&&ride.seats.includes(r.self)&&screen==='lift'){
      const mate=r.players.find(p=>p.slot!==r.self&&ride.seats.includes(p.slot))
      paint(view,now>=ride.until?'Upper station · Stepping off together':'Sharing the '+name(ride.kind)+' with '+(mate?.alias||'your friend'),[['Leave room','quit']],true);return
    }
    const end=screen==='finish',village=open&&pop.querySelector('.roam-base .actions-list')
    // The real gondola gate is in the village runout. Keep consent accessible
    // inside its modal; other dialogs and the phone never gain a board action.
    if(screen==='lift'||(!end&&pop.childElementCount&&!village)||end&&!me?.result){remove();return}
    const panel=end?pop.querySelector('.atlas'):village||view
    if(!panel){remove();return}
    const pair=r.players.filter(p=>p.active)
    if(pair.length<2){remove();return}
    const seated=ride?.seats.includes(r.self)
    if(ride&&seated&&!ride.started){
      paint(panel,'At the '+name(ride.kind)+' · Waiting for a friend',[['Step out of the queue','together-cancel']]);return
    }
    if(ride?.started){remove();return}
    const pose=rider?[0,rider.x,rider.d]:null
    const available=Object.keys(stops).filter(k=>(!ride||ride.kind===k)&&(!ride||ride.terminal===end)&&(end||nearFriendLift(pose,stops[k])))
    if(available.length&&open&&(rider.crash||rider.down||!rider.contact||rider.speed>5.5)){
      paint(panel,'Slow to a stop at the '+name(available[0])+' to board together');return
    }
    if(available.length){paint(panel,ride?'Your friend is waiting':'Ride back up together',available.map(k=>[(ride?'Join on the ':'Take the ')+name(k),'together-board:'+k]));return}
    if(ride&&!end&&rider&&!ride.terminal){
      const who=r.players.find(p=>p.slot===ride.seats[0]),gap=Math.round(stops[ride.kind].at-rider.d)
      const distance=open?Math.round(Math.hypot(gap,stops[ride.kind].x-rider.x)):Math.abs(gap)
      paint(panel,(who?.alias||'Your friend')+' at the '+name(ride.kind)+' · '+distance+' m '+(open?'away':gap>=0?'downhill':'uphill'));return
    }
    remove()
  }}
}
