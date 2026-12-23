import {catchups} from './friend-round.js'
import {openMountains} from './open-firnhallow.js'
// Keep buttons stable while snapshots arrive: no lost touch or keyboard focus.
const row=(b,label,cmd)=>{if(b.textContent!==label)b.textContent=label;if(b.dataset.do!==cmd)b.dataset.do=cmd;b.hidden=!label}
export function mountOpenFriends(surface,s){
 if(!s?.transport||!s.room?.course.open)return
 const d=document.createElement('section');d.className='open-friend-dock';d.hidden=true;d.setAttribute('aria-label','Friends on '+(openMountains.find(m=>m.id===s.room.course.open)?.name||'the mountain'))
 const button=()=>{const b=document.createElement('button');b.type='button';b.hidden=true;d.append(b);return b}
 d._catch=button();d._join=button();d._status=document.createElement('span');d._status.role='status';d.append(d._status)
 d.addEventListener('pointerdown',e=>e.stopPropagation());surface.append(d)
}
export function syncOpenFriends(s,surface,rider,trails,meet){
 if(!s?.transport||!s.room?.course.open||!surface||!rider)return
 const d=surface.querySelector('.open-friend-dock');if(!d)return
 const r=s.room,p=r.course.open==='tarnholt'&&r.pole,site=p&&trails?.siteById(p.id),now=Date.now()+s.clock
 const far=catchups(r,rider.d).sort((a,b)=>Math.hypot(a.pose[1]-rider.x,a.pose[2]-rider.d)-Math.hypot(b.pose[1]-rider.x,b.pose[2]-rider.d))[0]
 row(d._catch,far?'Catch up · '+far.alias:'',far?'room-catch-up:'+far.slot:'')
 let label=''
 if(p&&site){
   const joined=p.joined.includes(r.self),from=r.players.find(q=>q.slot===p.from)
   if(joined&&p.go){
     const key=r.round+':'+p.key
     if(s.openPoleKey!==key){s.openPoleKey=key;meet(site,p,now)}
     const count=Math.ceil((p.go-now)/1000);label=site.name+(count>0?' · '+count:' · Push off together!')
   }else if(!p.go)label=p.from===r.self?'Invited friends · '+site.name:(from?.alias||'Friend')+' invites you to '+site.name
   row(d._join,!joined&&(!p.go||now<p.go)?'Join '+site.name:p.from===r.self&&!p.go?'Cancel invitation':'',p.from===r.self?'pole-cancel':'pole-join')
 }else row(d._join,'','')
 if(d._status.textContent!==label)d._status.textContent=label
 d.hidden=!far&&!label
}

