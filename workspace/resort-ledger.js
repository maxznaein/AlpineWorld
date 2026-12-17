import {goal,projects,duties} from '../src/resort.js'
import {makeCourse,mountains} from '../src/trails.js'
import {newStory,advanceStory,storyCard} from './resort-story.js'
import {demand} from './common.js'

export function startLedger(){
  return {schema:1,day:1,opened:0,credits:0,stars:0,counts:Object.fromEntries(duties.map(d=>[d,0])),
    built:[],today:[],eventId:0,recent:[],story:newStory()}
}
export function shiftCourse(s){
  const {n,r,tuning}=s.base
  const route=(r+s.progress.day-1)%mountains[n].runs.length
  const powder=Math.min(75,tuning.powder+(s.progress.built.includes('snow')?10:0))
  const c=makeCourse(n,route,{...tuning,powder},'free')
  return {n,r:route,mode:'free',tuning:c.tuning,length:c.length,gates:0}
}
function context(s){
  const {day,opened,credits,stars,counts,built,today}=s.progress
  return {day,opened,credits,stars,counts:{...counts},built:[...built],today:[...today],
    round:s.round,mountain:s.course.n,piste:s.course.r}
}
export function brief(s){
  const card=storyCard(s.progress.story,context(s))
  if(!card)return null
  const label=(v,n)=>typeof v==='string'?v.trim().slice(0,n):''
  const choices=(Array.isArray(card.choices)?card.choices:[]).slice(0,4)
    .filter(c=>typeof c?.id==='string'&&/^[a-zA-Z0-9_-]{1,32}$/.test(c.id))
    .map(c=>({id:c.id,label:label(c.label,60)}))
  return {title:label(card.title,80),text:label(card.text,500),choices,revision:s.progress.eventId}
}
// An event contains no sign-in identifier, invitation, ticket or private gear.
// The database appends it in the same transaction as the state change.
export function record(s,events,type,actor,now,fields={}){
  const p=s.progress
  const e={id:++p.eventId,type,at:now,day:p.day,round:s.round,n:s.course.n,r:s.course.r,
    by:actor?{slot:actor.slot,alias:actor.alias}:null,...fields}
  p.story=advanceStory(p.story,e,context(s))
  demand(p.story&&JSON.stringify(p.story).length<=8192,'Team checkpoint is too large.',409,'story')
  p.recent=[...p.recent.slice(-7),e]
  events.push(e)
}
export function settle(s,events,member,result,now){
  if(member.result)return
  member.result=result
  const p=s.progress
  if(result.success){
    p.credits+=result.credits
    p.stars+=result.stars
    p.counts[member.role]++
    member.shifts++
    member.earned+=result.credits
    if(!p.today.includes(member.role))p.today.push(member.role)
  }
  record(s,events,'duty_finished',member,now,{...result})
  if(p.today.length>=goal&&p.opened<p.day){
    p.opened++
    p.credits+=60
    record(s,events,'piste_opened',null,now,{bonus:60,roles:[...p.today]})
  }
}
export function ballot(s,events,member,active,id,now){
  const p=s.progress
  demand(!s.starts,'Vote for improvements at the lodge.',409,'wait')
  if(id===null){member.vote=null;return}
  const plan=projects[id]
  demand(Object.hasOwn(projects,id),'Choose a listed improvement.')
  demand(!p.built.includes(id),'The team already built this improvement.',409,'built')
  demand(p.credits>=plan.cost,'Finish more jobs to pay for this improvement.',409,'funds')
  member.vote=id
  const votes=active.filter(m=>m.vote===id)
  if(votes.length>active.length/2){
    p.credits-=plan.cost
    p.built.push(id)
    for(const m of s.people)m.vote=null
    s.course=shiftCourse(s)
    record(s,events,'improvement_built',member,now,{project:id,cost:plan.cost,voters:votes.map(m=>m.slot)})
  }
}
export function publicProgress(s){
  const {story,...visible}=s.progress
  return {...visible,seed:s.seed,paid:[...s.paid],brief:brief(s)}
}
