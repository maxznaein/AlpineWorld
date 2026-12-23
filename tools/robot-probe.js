// Appended in memory by robot-build ONLY (imports resolve relative to src/main.js).
import {modes as robotModes} from './config.js'
import {tumble as robotTumble} from './physics.js'
import {contact as solidTouch} from './solids.js'
const count=n=>Math.max(0,Math.min(60000,Number(n)|0))
const nonfinite=r=>Object.keys(r||{}).filter(k=>typeof r[k]==='number'&&!Number.isFinite(r[k]))
// The production loop is used for input/overlays, camera, HUD and finish. Between
// sampled views, drive the very same live rider and course at their fixed 120 Hz.
window.robot={
 catalog:mountains.map((m,n)=>({id:m.id,name:m.name,n,runs:m.all.map(a=>a[0])})),modes:Object.keys(robotModes),
 async pick(n,r,mode,board){
   if(!mountains[n]?.all[r]||!Object.hasOwn(robotModes,mode))throw Error('Unknown piste or mode')
   if(roam.on)roamLeave()
   leaveCareer(); action('sport:'+Number(board));Object.assign(player,{n,r,mode,day:''});await menu()
   if(busy||screen!=='menu')throw Error('Mountain did not load')
   action('start')
   if(screen!=='ride'||course.route!==r||course.mountain!==n||course.mode!==mode||rider.board!==board)throw Error('Wrong start')
 },
 jobSlice(n){const limit=career.view().item?.need?.top
   for(let i=0;i<count(n)&&!rider.ended;i++){
     if(work)work.tick(rider,course,work.pilot(rider),step,true,event)
     else tick(rider,course,{steer:pilot(course,rider)??0,jump:course.mode==='park'&&rider.contact&&rider.launch>0,brake:!!limit&&rider.speed*3.6>limit-12,tuck:course.mode==='downhill'&&!limit},step,true,event)
     if(brief)cut(rider,course,brief,thump)
   }
   const ended=rider.ended;if(ended)end();return {ended,view:career.view()}
 },
 chapterSlice(n){
   for(let i=0;i<count(n)&&!rider.ended;i++){
     const g=course.gates[rider.index],a=g?Math.atan2(g.x-rider.x,Math.max(3,g.d-rider.d)):0
     tick(rider,course,{steer:g?clamp(a*1.6-rider.yaw*.38,-1,1):0,jump:course.mode==='park'&&i===430},step,!g,event,{classic:true})
   }
   const ended=rider.ended;if(ended)end();return {ended,view:tour.view()}
 },
 fall(){robotTumble(rider,1,event,{kind:'edge',speed:rider.speed,dir:1})},
 rideSlice(seconds){
   if(screen!=='ride'||!rider||freeze||busy)throw Error('Cannot pilot while '+screen+' or a modal is open')
   const c=course,r=rider,issues=new Set(),u={steer:0},start=r.d
   let ended=false
   countdown=0
   for(let i=0;i<count(Math.round(seconds/step))&&!r.ended;i++){
     const steer=pilot(c,r);u.steer=steer??0;u.tuck=!r.contact||r.speed<2;u.jump=c.mode==='park'&&r.contact&&r.launch>0
     if(roamSlope){if(roamSlope.step(r,u,step,steer==null,prefs))roamBottom()}
     else tick(r,c,u,step,steer==null,event,prefs)
     tally?.tick(r)
     if(i%24===0){
       if(![r.x,r.d,r.y,r.yaw,r.speed].every(Number.isFinite)){issues.add('nonfinite-rider');break}
       if(r.y<c.heightAt(r.x,r.d)-.22)issues.add('skier-under-snow')
     }
     if(roamSlope?.atBase)break
   }
   if(r.ended){ended=true;end()}else if(runUI){updateHUD();updateRoamGates()}
   return {ended,atBase:!!roamSlope?.atBase,d:r.d,x:r.x,time:r.time,length:c.length,crash:r.crash?.phase||null,start,issues:[...issues]}
 },
 inspect(){
   const c=course,r=rider,w=world,cam=w?.camera,p=cam?.position,at=x=>Math.round(x*100)/100
   const findings=[],visible=el=>el.getClientRects().length&&!el.closest('[hidden],[inert]')&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).opacity!=='0'
   if(r&&screen==='ride'){
     for(const k of nonfinite(r))findings.push('nonfinite rider.'+k)
     if(r.y<c.heightAt(r.x,r.d)-.22)findings.push('rider below snow')
   }
   if(p&&['ride','lift'].includes(screen)){
     const cx=p.x,cd=-p.z,cy=p.y,h=c.heightAt(cx,cd)
     if(![cx,cd,cy,h,cam.quaternion.x,cam.quaternion.y,cam.quaternion.z,cam.quaternion.w].every(Number.isFinite))findings.push('nonfinite camera')
     if(cy<h-.2)findings.push('camera below terrain by '+at(h-cy)+'m')
     if(screen==='ride'&&!roamTrip){
       for(const ob of c.solids||[])if(ob.kind==='building'&&cy<ob.top-.15&&cy>c.heightAt(ob.x,ob.d)+.15&&solidTouch(ob,cx,cd,0))findings.push('camera inside building')
       for(const f of c.people?.(cd-1,cd+1,r?.time||0)||[]){const fh=c.heightAt(f.x,f.d)
         if(Math.hypot(f.x-cx,f.d-cd)<.19*f.s&&cy>fh+.2&&cy<fh+1.55*f.s)findings.push('camera inside skier')}
     }
   }
   // Only actual controls on the active layer. Off-screen items in a user-
   // scrollable list are reachable, not broken; clipped fixed controls are not.
   const phoneRoot=document.querySelector('.aw-phone,.phone-shell,#phone')
   const root=phone.open&&phoneRoot||(!pop.hidden&&pop.childElementCount&&pop)||view
   const bs=[...root.querySelectorAll('button:not([disabled]),a[href],[role=button]')].filter(visible)
   const label=b=>b.dataset.do||b.getAttribute('aria-label')||b.textContent.trim().slice(0,55)||b.id||b.tagName
   const scrollable=(b,axis)=>{for(let a=b.parentElement;a&&a!==document.body;a=a.parentElement){const s=getComputedStyle(a)
       if(/auto|scroll/.test(s[axis==='x'?'overflowX':'overflowY'])&&(axis==='x'?a.scrollWidth>a.clientWidth+2:a.scrollHeight>a.clientHeight+2))return true}return false}
   const hits=[]
   for(const b of bs){let q=b.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2
     if(b.closest('.slide[aria-hidden=true],.slide[inert]'))continue
     if(x<0||x>=innerWidth||y<0||y>=innerHeight){if(!scrollable(b,x<0||x>=innerWidth?'x':'y'))findings.push('off-screen control: '+label(b));continue}
     let e=document.elementFromPoint(x,y)?.closest('button:not([disabled]),a[href],[role=button]')
     if(e&&e!==b&&!b.contains(e)&&!e.contains(b)&&root.contains(e)&&!scrollable(b,'x')&&!scrollable(b,'y'))hits.push('control occluded: '+label(b)+' by '+label(e))
   }
   if(!bs.length&&['menu','finish','map','lift'].includes(screen)&&!film.on&&!busy)findings.push('no visible control on '+screen)
   return {screen,dialogs:dialogs.map(d=>String(d).slice(0,18)),rider:r?{x:at(r.x),d:at(r.d),y:at(r.y)}:null,
   draws:w?.renderer?.info.render.calls,triangles:w?.renderer?.info.render.triangles,findings:[...new Set([...findings,...hits])]}
 }
}
