// Resort work that is done on the piste: grooming at night and bringing a
// casualty down. A story job names one with `work:'groom'` or
// `work:'rescue'`. The run object steps the rider instead of the plain
// physics tick and reports what the job is judged on.
import {GroomRun,Snowcat} from './groomer.js'
import {RescueRun,RescueView} from './rescue.js'
import {lights} from './day.js'

// A grooming shift is driven after the lifts close. The course keeps its
// snow and takes the night's light, with stars and no aurora.
export function afterDark(c){
  if(c.m.weather!==5){c.m={...c.m,weather:5,light:lights[5],dark:true};c.dayKey=(c.dayKey||'')+'n'}
  return c
}

// Returns null for an ordinary ride. `rider` is the freshly spawned state.
export function startWork(kind,course,rider){
  const run=kind==='groom'?new GroomRun(course):kind==='rescue'?new RescueRun(course):null
  return run?run.begin(rider):null
}
// The models, lights and tracks that go with a run. World owns the result.
export const workView=(scene,course,run)=>run.kind==='groom'?new Snowcat(scene,course,run):new RescueView(scene,course,run)
// Rewrites the finish panel of an ordinary run for a work run.
export function debrief(panel,run,rider){
  const title=panel.querySelector('h2'),total=panel.querySelector('.total')
  if(title)title.textContent=run.failed?'Not finished':run.kind==='groom'?'Lane groomed':'Casualty delivered'
  if(!total)return
  const line=document.createElement('p')
  line.className='penalty'
  line.textContent=run.failed||run.summary(rider)
  total.after(line)
}
