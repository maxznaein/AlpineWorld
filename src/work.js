// Resort work that is done on the piste: grooming at night and bringing a
// casualty down. A story job names one with `work:'groom'` or
// `work:'rescue'`. The run object steps the rider instead of the plain
// physics tick and reports what the job is judged on.
import {GroomRun,Snowcat} from './groomer.js'
import {RescueRun,RescueView} from './rescue.js'
import {lights} from './day.js'
import {DutyRun,dutyKinds} from './duties.js'
import {DutyView} from './duty-view.js'
import {roles} from './resort.js'
import {LessonView} from './lesson-view.js'

// A grooming shift is driven after the lifts close. The course keeps its
// snow and takes the night's light, with stars and no aurora.
export function afterDark(c){
  if(c.m.weather!==5){c.m={...c.m,weather:5,light:lights[5],dark:true};c.dayKey=(c.dayKey||'')+'n'}
  // Boreal is dark already: a night shift there still closes the lifts.
  else if(!c.m.dark)c.m={...c.m,dark:true}
  return c
}

// A co-op job by its role name. The piste crew's job is the grooming shift.
export const workFor=role=>role==='crew'?'groom':role
// Returns null for an ordinary ride. `rider` is the freshly spawned state.
// `seed` is the shift's shared number, so a crew sees the same posts.
export function startWork(kind,course,rider,seed=0){
  const run=kind==='groom'?new GroomRun(course):kind==='rescue'?new RescueRun(course):dutyKinds.includes(kind)?new DutyRun(course,kind,seed):null
  return run?run.begin(rider):null
}
// A rider who reconnects mid-shift picks the job up from the last report the
// lodge holds: the counters, the sled if it was loaded, the share groomed.
export function resumeWork(run,w){
  if(!run||!w)return
  if(run.kind==='rescue'){run.phase=w.phase||'reach';run.jolts=w.jolts;run.wait=run.phase==='load'?.5:0}
  else if(run.kind==='groom'){
    run.done=Math.round(w.cover/100*run.total)
    run.passed=Math.min(run.lane.rows,Math.max(0,Math.floor(run.r.d-run.lane.d0)))
  }else{
    Object.assign(run.tally,{path:w.path,hits:w.hits,hard:w.hard,powder:w.powder,arcs:w.arcs})
    // The posts already behind the rider keep the side they were passed on.
    let n=0
    for(const p of run.posts)if(run.r.d>=p.d){const c=w.path[n++]||(run.r.x<run.c.center(p.d)?'L':'R');p.passed=(c==='L'?-1:1)===p.side?1:-1}
    if(run.kind!=='scout'){run.tally.path='';for(const p of run.posts)if(run.r.d>=p.d)run.tally.path+='L'}
  }
}
// The models, lights and tracks that go with a run. World owns the result.
export const workView=(scene,course,run,remote=false)=>run.kind==='lesson'?new LessonView(scene,course,run):run.kind==='groom'?new Snowcat(scene,course,run,remote):run.kind==='rescue'?new RescueView(scene,course,run):new DutyView(scene,course,run)
// A crewmate's job as it looks from here: their snowcat and its corduroy,
// their sled, their class. It follows the poses and reports the lodge relays.
export class Mate{
  constructor(scene,course,role,seed){
    this.r={x:0,d:0,y:0,yaw:0,pitch:0,bank:0,jump:0,speed:0,time:0,hits:0,length:0,top:0}
    this.run=startWork(workFor(role),course,this.r,seed)
    this.cat=this.run.kind==='groom'
    if(this.cat)this.run.path.length=0
    this.view=workView(scene,course,this.run,true)
  }
  update(w,dt,state,work,freeze){
    const r=this.r
    for(const k of ['x','d','y','yaw','pitch','bank','jump','speed'])r[k]=state[k]||0
    if(work&&work!==this.seen){this.seen=work;resumeWork(this.run,work)}
    if(this.cat)this.run.sweep(r)
    this.view.frame(w,dt,r,freeze,true)
  }
  dispose(){this.view.dispose()}
}
// Rewrites the finish panel of an ordinary run for a work run.
export function debrief(panel,run,rider){
  if(run.debrief)return run.debrief(panel)
  const title=panel.querySelector('h2'),total=panel.querySelector('.total')
  if(title)title.textContent=run.failed?'Not finished':run.kind==='groom'?'Lane groomed':run.kind==='rescue'?'Casualty delivered':roles[run.kind].name+(run.score().success?' done':' · not this time')
  if(!total)return
  const line=document.createElement('p')
  line.className='penalty'
  line.textContent=run.failed||run.summary(rider)
  total.after(line)
}
