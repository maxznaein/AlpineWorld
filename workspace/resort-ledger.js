import {goal,projects,duties,legacy,rules,weathers,weatherAt,troubles,troubleAt,troubleCost,needed,cleared} from '../src/resort.js'
import {makeCourse,mountains} from '../src/trails.js'
import {newStory,advanceStory,storyCard} from './resort-story.js'
import {demand} from './common.js'

export function startLedger(){
  return {schema:1,day:1,opened:0,credits:0,stars:0,counts:Object.fromEntries(duties.map(d=>[d,0])),
    built:[],today:[],eventId:0,recent:[],story:newStory(),trouble:null}
}
// The shift's piste, weather and plan. Everything here is what a rider
// meets on the hill: deeper snow, a sky, fewer trees, bigger kickers, night.
export function shiftCourse(s){
  const {n,r,tuning}=s.base,built=s.progress.built,plan=s.plan||{}
  const route=(r+s.progress.day-1)%mountains[n].runs.length
  const weather=weatherAt(s.base,s.round),w=weathers[weather]
  const powder=Math.min(75,tuning.powder+(built.includes('snow')?10:0)+w.powder)
  const night=!!plan.night&&built.includes('lights'),park=!!plan.park&&built.includes('park')
  const patch={...tuning,powder,trees:built.includes('glades')?Math.max(25,Math.round(tuning.trees*.65/5)*5):tuning.trees,
    jumps:park?150:tuning.jumps}
  const c=makeCourse(n,route,patch,'free')
  return {n,r:route,mode:'free',tuning:c.tuning,length:c.length,gates:0,day:'1-'+w.sky,night,park,weather}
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
    member.stars=(member.stars||0)+result.stars
    if(!p.today.includes(member.role))p.today.push(member.role)
  }
  record(s,events,'duty_finished',member,now,{...result})
  if(result.success)mend(s,events,member,now)
  if(p.today.length>=goal&&p.opened<p.day){
    p.opened++
    p.credits+=60
    record(s,events,'piste_opened',null,now,{bonus:60,roles:[...p.today]})
  }
}
// A finished job that the trouble on the hill needs counts toward it once.
function mend(s,events,member,now){
  const p=s.progress,t=p.trouble
  if(!t||!troubles[t.kind]?.need.includes(member.role)||t.done.some(d=>d.role===member.role))return
  t.done.push({role:member.role,slot:member.slot,alias:member.alias,round:s.round})
  member.fixes=(member.fixes||0)+1
  if(t.done.length<needed(t.kind,p.built))return
  const well=t.done.every(d=>d.round===s.round),pay=cleared(well)
  p.credits+=pay.credits
  p.stars+=pay.stars
  p.trouble=null
  record(s,events,'trouble_cleared',null,now,{kind:t.kind,well,...pay,helpers:t.done.map(d=>d.slot)})
}
// At the end of a shift trouble left on the hill costs reputation. A new
// shift may bring new trouble, never two at once.
export function toll(s){
  const p=s.progress,t=p.trouble
  if(!t)return null
  const cost=Math.min(p.stars,troubleCost[t.kind]||0)
  p.stars-=cost
  return {trouble:t.kind,cost}
}
export function trouble(s,events,now){
  const p=s.progress
  if(p.trouble)return
  const kind=troubleAt(s.base,s.round,weatherAt(s.base,s.round))
  if(!kind)return
  p.trouble={kind,since:s.round,done:[]}
  record(s,events,'trouble_started',null,now,{kind,need:needed(kind,p.built)})
}
export function ballot(s,events,member,active,id,now){
  const p=s.progress
  demand(!s.starts,'Vote for improvements at the lodge.',409,'wait')
  if(id===null){member.vote=null;return}
  const plan=projects[id]
  demand(Object.hasOwn(projects,id),'Choose a listed improvement.')
  demand(!p.built.includes(id),'The team already built this improvement.',409,'built')
  demand(p.stars>=(plan.rep||0),'The resort needs more reputation for this.',409,'reputation')
  demand(p.credits>=plan.cost,'Finish more jobs to pay for this improvement.',409,'funds')
  member.vote=id
  const votes=active.filter(m=>m.vote===id)
  // More than half the crew builds it. On a split crew the lead decides.
  const lead=votes.some(m=>m.slot===s.leader)&&votes.length>=2&&votes.length*2>=active.length
  if(votes.length>active.length/2||lead){
    p.credits-=plan.cost
    p.built.push(id)
    for(const m of s.people)m.vote=null
    s.course=shiftCourse(s)
    record(s,events,legacy.includes(id)?'improvement_built':'upgrade_built',member,now,{project:id,cost:plan.cost,voters:votes.map(m=>m.slot)})
  }
}
export function publicProgress(s){
  const {story,...visible}=s.progress,t=visible.trouble
  return {...visible,seed:s.seed,paid:[...s.paid],brief:brief(s),rules,
    plan:{night:!!s.plan?.night,park:!!s.plan?.park},
    weather:{now:weatherAt(s.base,s.round),next:weatherAt(s.base,s.round+1)},
    trouble:t?{kind:t.kind,since:t.since,need:needed(t.kind,visible.built),done:t.done.map(d=>({...d}))}:null}
}
