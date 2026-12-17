// Technique: what the rider has learned so far. Nobody starts out carving.
// A skier begins in a snowplough and a snowboarder in a side slip, and
// practice (turns linked, metres ridden, runs finished) brings the next
// stage. Skis and board are learned separately, as they are on a real hill.
// What each stage does to the riding is in physics.js (`stages`); this file
// only keeps count. Pure: no DOM and no Three.js.
export const techniqueKey='alpineworld.technique.v1'
export const full=4
// Practice points needed to hold each stage.
export const marks=Object.freeze([0,250,700,1600,3000])
export const stages=Object.freeze({
  ski:[
    ['Snowplough','Tips together, tails apart. The plough does the braking, so it never gets fast. Steer by pressing on the outside ski.'],
    ['Plough turns','The plough opens to start each turn, then the skis come together to finish it. A little more speed, and a first try at a tuck.'],
    ['Parallel turns','Skis side by side all the way round. The tails still skid, which is how you keep the speed down on a steeper piste.'],
    ['Carving','Up on the edges. The ski bends and draws the arc itself, so a turn stops costing speed.'],
    ['Race carving','Everything the edge will hold, a full tuck and nothing held back.']],
  board:[
    ['Side slip','Across the hill on the heel edge, letting the board slide. Slow, and always under control.'],
    ['Skidded turns','The board comes round through the fall line and skids to the other edge. A little more speed.'],
    ['Linked turns','One turn runs into the next without a stop in between. The tail still skids to check the speed.'],
    ['Carving','On the edge from start to finish, leaving one thin line in the snow.'],
    ['Race carving','Everything the edge will hold, a full tuck and nothing held back.']]
})
const sport=board=>board?'board':'ski'
export const stageName=(board,level)=>stages[sport(board)][Math.max(0,Math.min(full,Math.floor(level)||0))][0]
export const levelFor=points=>marks.reduce((l,m,i)=>points>=m?i:l,0)
// What a child of that age can do in the Fall Line story.
export const byAge=age=>age<=6?0:age<=7?1:age<=12?2:age<=14?3:full
// One run's worth of practice. A linked turn is worth most, because that is
// what is being learned; a fall takes a little back.
export function practice({distance=0,turns=0,finished=false,falls=0}={}){
  const n=Math.floor(Math.max(0,distance)/100)+3*Math.max(0,turns)+(finished?20:0)+(finished&&!falls?10:0)-5*Math.max(0,falls)
  return Math.max(0,Math.min(400,Math.round(n)))
}
// Counts linked turns and distance as a run goes by. A turn counts when the
// rider has swung clearly one way and then clearly the other, on the snow
// and moving, no sooner than half a second after the last.
export function createTally(){
  let side=0,turns=0,last=-1,from=null
  return {
    tick(r){
      from??=r.d
      const t=r.turn||0
      if(!r.contact||r.speed<2||Math.abs(t)<.35)return
      const s=Math.sign(t)
      if(s===side)return
      if(side&&r.time-last>=.5){turns++;last=r.time}
      side=s
    },
    stats:r=>({distance:Math.max(0,r.d-(from??r.d)),turns,finished:!!r.ended,falls:r.falls||0})
  }
}
export function createTechnique(store){
  const whole=v=>Number.isFinite(v)&&v>0?Math.min(1e6,Math.floor(v)):0
  let s={ski:0,board:0}
  try{
    const v=JSON.parse(store.getItem(techniqueKey))
    if(v&&typeof v==='object')s={ski:whole(v.ski),board:whole(v.board)}
  }catch{}
  const save=()=>{try{store.setItem(techniqueKey,JSON.stringify(s));return true}catch{return false}}
  const level=board=>levelFor(s[sport(board)])
  function view(board){
    const points=s[sport(board)],l=levelFor(points),[name,text]=stages[sport(board)][l]
    const next=l<full?{name:stages[sport(board)][l+1][0],left:marks[l+1]-points,part:(points-marks[l])/(marks[l+1]-marks[l])}:null
    return {board:!!board,level:l,name,text,points,next}
  }
  // Practice from one run. Says what was gained and whether a stage was reached.
  function earn(board,stats){
    const before=level(board),gained=practice(stats)
    s[sport(board)]=whole(s[sport(board)]+gained)
    save()
    return {...view(board),gained,up:level(board)>before}
  }
  // Something learned elsewhere (the story's years) is not learned twice.
  function atLeast(board,l){
    const need=marks[Math.max(0,Math.min(full,Math.floor(l)||0))]
    if(s[sport(board)]>=need)return false
    s[sport(board)]=need
    save()
    return true
  }
  return {level,view,earn,atLeast}
}
