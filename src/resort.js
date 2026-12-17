// Shared rules for a co-operative mountain: up to six riders join a resort
// by code, take different jobs and open pistes together. The room service
// in workspace/ scores every report with these same functions, so the
// browser and the server can never disagree about what a shift was worth.
// The service contract (codes, shifts, credits, votes, events) is the one
// from the 2.5 project. The jobs are this game's own work runs.
import {clamp} from './trails.js'

export const roles={
  rescue:{name:'Mountain rescue',short:'Rescue',icon:'rescue',color:'#ff8e60',
    task:'Find the casualty by the crossed skis and stop beside them. Bring the sled down slowly with as few jolts as you can.'},
  crew:{name:'Piste crew',short:'Grooming',icon:'work',color:'#f9d769',
    task:'Drive the snowcat down the last kilometre. Keep the tiller between the marker wands and off the banks.'},
  school:{name:'Ski school',short:'Lesson',icon:'school',color:'#79dfff',
    task:'Lead the class down. Link at least 16 round turns between 15 and 45 km/h, the speed a class can follow.'},
  scout:{name:'Patrol sweep',short:'Sweep',icon:'compass',color:'#b7bcff',
    task:'Check the three marker posts on the way down. Pass at least two on the side of the piste the plan gives.'},
  supplies:{name:'Lift supplies',short:'Delivery',icon:'box',color:'#7ce5c6',
    task:'Take spare parts down to the lift. Finish with at most two knocks: hard landings, falls, banks or trees.'},
  survey:{name:'Snow survey',short:'Survey',icon:'flake',color:'#93d9ff',
    task:'Sample at least 60 m of fresh snow along the edges of the piste, then return to base.'}
}
export const duties=Object.keys(roles)
export const projects={
  workshop:{name:'Lift workshop',icon:'work',cost:80,
    benefit:'Earn 15 extra credits for each grooming, delivery or sweep shift.'},
  snow:{name:'Snow guns',icon:'flake',cost:100,
    benefit:'Add 10 cm of fresh snow to future shifts, up to 75 cm.'},
  patrol:{name:'Patrol station',icon:'rescue',cost:135,
    benefit:'Earn 25 extra credits for every rescue, lesson or snow survey.'}
}
export const messages=['Meet at base','I need a hand','On my way','Nice work!']
export const goal=3
export const resortLifetime=30*24*60*60*1000

// Limits each job is judged on. One table for the run, the lodge and the server.
export const marks={
  rescue:[3,1],            // jolts for two and for three stars
  crew:[70,80,90],         // percent of the lane
  school:[16,28,40],       // linked turns
  survey:[60,150,300],      // metres of fresh snow
  knocks:2,                // a delivery survives this many
  classSpeed:[15/3.6,45/3.6],
  edge:.62,                // share of the half width where the fresh snow lies
  hard:.55                 // seconds of air that make a hard landing
}
// The three posts of a sweep, in metres, and the side each is checked from.
export const posts=length=>[.3,.55,.8].map(k=>Math.round(length*k))
export const routePlan=seed=>['LRL','RRL','LLR','RLR','LRR','RLL'][seed%6]
export const sides=plan=>[...plan].map(c=>c==='L'?'left':'right').join(', ')
const matched=(path,seed)=>[...path].filter((c,i)=>routePlan(seed)[i]===c).length

// What a rider reports while working: counters only, never a score.
export const blank=()=>({path:'',hits:0,hard:0,powder:0,arcs:0,cover:0,jolts:0,phase:''})
export function checkpoint(run){
  const w=blank()
  if(!run)return w
  if(run.kind==='rescue')return {...w,phase:run.phase,jolts:run.jolts}
  if(run.kind==='groom')return {...w,cover:Math.floor(run.cover)}
  const t=run.tally
  return {...w,path:run.kind==='scout'?t.path:'',hits:t.hits,hard:t.hard,powder:Math.floor(t.powder),arcs:t.arcs}
}
const small=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max
const phases=['reach','load','carry']
// Reject a malformed report before any other rider sees it. Keep only the
// measured counters and only the ones the job uses.
export function cleanWork(input,role,pose,length){
  if(!input||!Object.hasOwn(roles,role)||typeof input.path!=='string'||typeof input.phase!=='string'||
    !small(input.hits,0,10000)||!small(input.hard,0,10000)||!small(input.powder,0,length*5)||
    !small(input.arcs,0,50000)||!small(input.cover,0,100)||!small(input.jolts,0,10000))return null
  const passed=d=>posts(length).filter(p=>d>=p).length
  const {path,hits,hard,powder,arcs,cover,jolts,phase}=input
  if(role==='scout'?!/^[LR]{0,3}$/.test(path)||path.length<passed(pose.d-.02)||path.length>passed(pose.d+.02):path!=='')return null
  if(role==='rescue'?!phases.includes(phase):phase!=='')return null
  if(role!=='rescue'&&jolts||role!=='crew'&&cover)return null
  return {path,hits,hard,powder,arcs,cover,jolts,phase}
}
export function liveTask(role,w,seed){
  if(!w)return roles[role].short
  if(role==='rescue')return w.phase==='carry'?'Sled · '+w.jolts+(w.jolts===1?' jolt':' jolts'):w.phase==='load'?'Loading the sled':'Finding the casualty'
  if(role==='crew')return 'Lane groomed '+w.cover+'%'
  if(role==='school')return Math.min(w.arcs,marks.school[0])+' / '+marks.school[0]+' class turns'
  if(role==='scout')return matched(w.path,seed)+' / 2 posts · '+sides(routePlan(seed))
  if(role==='supplies')return 'Cargo · '+(w.hits+w.hard)+' / '+marks.knocks+' knocks'
  return Math.min(marks.survey[0],w.powder)+' / '+marks.survey[0]+' m of fresh snow'
}
export function payment(role,stars,built){
  if(!stars)return 0
  const tools=['crew','supplies','scout'].includes(role)
  return 25+10*stars+(tools&&built.includes('workshop')?15:!tools&&built.includes('patrol')?25:0)
}
const tier=(n,steps)=>steps.filter(s=>n>=s).length
export function reportWork(role,seed,work,built){
  let stars=0,detail=''
  if(role==='rescue'){
    const down=work.phase==='carry'
    stars=!down?0:work.jolts<=marks.rescue[1]?3:work.jolts<=marks.rescue[0]?2:1
    detail=!down?'The casualty is still on the hill':work.jolts?work.jolts+(work.jolts===1?' jolt':' jolts')+' to the sled':'Not one jolt to the sled'
  }else if(role==='crew'){
    stars=tier(work.cover,marks.crew)
    detail='Lane groomed '+work.cover+'%'
  }else if(role==='school'){
    stars=tier(work.arcs,marks.school)
    detail=work.arcs+' turns the class could follow'
  }else if(role==='scout'){
    const n=matched(work.path,seed)
    stars=n>=2?n:0
    detail=n+' of 3 posts checked'
  }else if(role==='supplies'){
    const n=work.hits+work.hard
    stars=clamp(3-n,0,3)
    detail=n<=marks.knocks?'Spare parts delivered'+(n?' · '+n+(n===1?' knock':' knocks'):''):'Cargo damaged'
  }else if(role==='survey'){
    stars=tier(work.powder,marks.survey)
    detail=work.powder+' m sampled'
  }
  return {role,stars,success:stars>0,detail,credits:payment(role,stars,built)}
}
