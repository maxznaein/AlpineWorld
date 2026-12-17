// Getting on a lift has to be timed, as it does at any resort. This is the
// timing only: where the next hanger, chair or cabin is, when the rider
// acted and what came of it. Pure: no DOM and no Three.js. The picture and
// the button are in boardview.js.
//
// `x` is how far the carrier is from the loading line in metres, negative
// while it is still coming. A miss costs one carrier and never the ride:
// after two the liftie slows the lift and loads whoever asks, and after
// three nobody has to ask.
import {random} from './trails.js'
const {abs,min,max,sqrt,floor}=Math

// Speeds and spacings at the loading line. The drag lift is the owner's own
// resort, 2.4 m/s with a hanger about every 12 m; chairs pass at 2.3 m/s;
// cabins creep through the station with the doors open. Windows are in
// seconds and become metres at that speed: `early` before the line, `clean`
// after it, and up to `rough` the grab still holds but with a jerk.
const drag={speed:2.4,rush:2.4,gap:12,lead:6.2,out:2.6,first:[5.8,8.4],perfect:.1,early:.24,clean:.2,rough:.46,easy:1.6,slow:.6,settle:1.6}
export const lifts={
  button:{...drag,verb:'Grab',ask:'Grab the button as it reaches you'},
  tbar:{...drag,verb:'Grab',ask:'Grab the T-bar as it reaches you'},
  // Two beats: up to the load line once the chair in front has gone, then sit.
  chair:{speed:2.3,rush:2.3,gap:14,lead:6.2,out:3,first:[.9,1.5],perfect:.1,early:.24,clean:.2,rough:.44,easy:1.6,slow:.6,settle:1.5,
    hold:true,move:1.1,back:.8,clear:.9,verb:'Sit',ask:'Sit as the chair arrives'},
  // A cabin is easy to catch and a closed door only makes you wait.
  gondola:{speed:.7,rush:4.5,gap:13,lead:1.5,out:1.3,first:[2.2,3],perfect:.47,early:1.43,clean:.94,rough:1.43,easy:1,easySpeed:.75,slow:.8,settle:1.8,
    patient:true,verb:'Step in',ask:'Step in while the doors are open'}
}
const one=k=>k==='gondola'?'cabin':k==='chair'?'chair':k==='tbar'?'T-bar':'button'
// What the liftie says. Short, and never unkind.
const lines={
  perfect:{button:['Textbook. Off you go.','Smooth as you like.','That is how it is done.'],
    chair:['Lovely. Bar down, enjoy the ride.','Perfect sit. Down comes the bar.','You have done this before.'],
    gondola:['Right on cue. Mind your poles.','In you go. Plenty of room.','Perfect. Doors closing behind you.']},
  good:{button:['On you go.','Nicely caught.'],chair:['On you get. Bar down.','Nicely done.'],gondola:['In you go.','Welcome aboard.']},
  late:{button:['Late grab. Hold tight!','That one tugged. Hang on!'],chair:['Bit of a bump. You are on!','Scrambled on. Sit back!'],gondola:['Just made it. Doors closing!','Squeezed in!']},
  helped:{button:['There you go. Up you go.','Got you. Hold on.'],chair:['There you go. Sit back.','Got you. Bar down.'],gondola:['In you go. I have the doors.','There you go.']},
  early:{button:['Too soon. Let it come to you.','Early. The next one is yours.'],chair:['Too soon. Step back for the next chair.','Early. Wait for the next one.']},
  miss:{button:['Missed it. Another is right behind.','Gone. Next one is yours.'],chair:['Missed it. Step back, another is coming.','That one got away. Next chair.'],gondola:['Doors closed. Next cabin.','Missed it. Another cabin is coming.']},
  slow:{button:['No rush. I will slow it down.'],chair:['No rush. I will slow the lift.'],gondola:['No rush. I will hold the doors.']},
  auto:{button:['I will hand you the next one.'],chair:['Stand there. I will sit you on.'],gondola:['Step this way. I have the doors.']}
}
export const grades=['perfect','good','late','helped']
export function createBoarding({kind='chair',assist=true,seed=1,gap}={}){
  if(!lifts[kind])kind='chair'
  const k=lifts[kind],rng=random(Math.floor(seed)||1),family=kind==='tbar'?'button':kind
  const say=type=>{const list=lines[type][family];return list?list[floor(rng()*list.length)].replace('button',kind==='tbar'?'T-bar':'button'):''}
  const s={kind,phase:k.hold?'hold':'ready',x:0,speed:k.speed,travel:0,n:0,t:0,since:0,misses:0,presses:0,
    slowed:false,queued:false,auto:false,spent:false,free:!!k.hold,grade:'',clean:false,err:0,timer:0,note:'',noteFor:0,noteOf:'',gap:gap>1?gap:k.gap}
  s.x=-(k.first[0]+(k.first[1]-k.first[0])*rng())
  // The carrier's speed through the loading zone, and the window in metres.
  const pace=()=>k.speed*(assist?k.easySpeed||1:1)*(s.slowed?k.slow:1)
  const win=()=>{
    const g=k.speed*(assist?k.easy:1)*(s.slowed?1.5:1)
    return {perfect:k.perfect*g,early:k.early*g,clean:k.clean*g,rough:k.rough*g}
  }
  // The chair in front has gone by, and the one behind is not yet on top of the line.
  const canMove=()=>s.x>k.clear||s.x<-(k.move*pace()+win().early+.6)
  const tell=(type,extra={},text=lines[type]?say(type):'')=>{
    if(text){s.note=text;s.noteFor=type==='slow'||type==='auto'?3.2:type==='wait'?1.5:2.4;s.noteOf=type}
    return {type,say:text,...extra}
  }
  function miss(type,out){
    s.spent=true
    s.misses++
    if(k.hold&&(s.phase==='ready'||s.phase==='move')){s.phase='back';s.timer=k.back}
    out.push(tell(type))
    if(s.misses>=2&&!s.slowed){s.slowed=true;out.push(tell('slow'))}
    if(s.misses>=3&&!s.auto){s.auto=s.queued=true;out.push(tell('auto'))}
  }
  function board(grade){
    s.phase='aboard';s.grade=grade;s.err=s.x;s.since=0;s.timer=k.settle;s.queued=false
    s.clean=grade==='perfect'||grade==='good'
    return tell(grade,{grade,clean:s.clean,misses:s.misses})
  }
  function step(dt){
    const out=[]
    if(!(dt>0)||s.phase==='done')return out
    s.t+=dt
    // A note lasts a moment, and "wait" not a moment longer than the waiting.
    if(s.noteFor>0&&((s.noteFor-=dt)<=0||s.noteOf==='wait'&&s.can)&&s.phase!=='aboard')s.note=''
    if(s.phase==='aboard'){
      // The line runs on at full speed and takes the rider with it.
      s.speed+=max(-4*dt,min(4*dt,k.speed-s.speed))
      s.x+=s.speed*dt;s.travel+=s.speed*dt;s.since+=dt
      if((s.timer-=dt)<=0){s.phase='done';out.push({type:'done',grade:s.grade})}
      return out
    }
    if((s.phase==='move'||s.phase==='back')&&(s.timer-=dt)<=0)s.phase=s.phase==='move'?'ready':'hold'
    // Slow through the loading zone, quicker in between, braking in time to arrive at the zone speed.
    const v=pace(),zone=s.x>-k.lead&&s.x<k.out
    const want=zone?v:max(v,min(k.rush,sqrt(v*v+2*3*max(0,-k.lead-s.x))))
    s.speed+=max(-4*dt,min(4*dt,want-s.speed))
    const dx=s.speed*dt
    s.x+=dx;s.travel+=dx
    // Once the lift is slowed the liftie waves a waiting rider up to the line.
    if(s.phase==='hold'&&(s.slowed||s.queued)&&!s.spent&&canMove()&&s.x<0){s.phase='move';s.timer=k.move;out.push({type:'move',say:''})}
    if(s.phase==='ready'&&!s.spent){
      if(s.queued&&s.x>=-win().perfect)out.push(board('helped'))
      else if(s.x>win().rough)miss('miss',out)
    }
    if(s.phase!=='aboard'&&s.x>k.out){
      // A carrier nobody tried for still counts: a rider who never presses is loaded in the end.
      if(!s.spent&&!s.free)miss('miss',out)
      s.x-=s.gap;s.n++;s.spent=false;s.free=false
      out.push({type:'next',say:''})
    }
    return out
  }
  function press(){
    if(s.phase==='aboard'||s.phase==='done')return null
    s.presses++
    if(s.phase==='hold'){
      if(!canMove())return tell('wait',{},'Wait for the chair to pass.')
      s.phase='move';s.timer=k.move
      if(s.x>k.clear)s.spent=true
      return tell('move')
    }
    if(s.phase!=='ready')return null
    const w=win()
    if(!s.spent&&s.x>=-w.early&&s.x<=w.rough)return board(abs(s.x)<=w.perfect?'perfect':s.x<=w.clean?'good':'late')
    // With the lift slowed, asking is enough: the liftie loads the next one.
    if(s.slowed){s.queued=true;s.note='';return tell('queued')}
    if(s.spent||s.x<-k.lead)return tell('wait')
    if(k.patient)return tell('wait',{},'The doors are still closed.')
    const out=[]
    miss('early',out)
    return out[0]
  }
  // For tests, bots and a skipped boarding: on, now, with the given grade.
  function force(grade='perfect'){
    if(s.phase==='aboard'||s.phase==='done')return null
    if(!grades.includes(grade))grade='helped'
    const w=win()
    s.x=grade==='good'?w.clean*.8:grade==='late'?(w.clean+w.rough)/2:0
    s.phase='ready';s.spent=false
    return board(grade)
  }
  // Everything the timing strip draws, as fractions of its length.
  function cue(){
    const w=win(),span=k.lead+k.out,f=x=>max(0,min(1,(x+k.lead)/span))
    const live=s.phase!=='aboard'&&s.phase!=='done'&&s.x>=-k.lead&&s.x<=k.out
    return {at:live?f(s.x):null,line:f(0),from:f(-w.early),clean:f(w.clean),to:f(w.rough),sweet:[f(-w.perfect),f(w.perfect)],
      open:live&&s.phase==='ready'&&!s.spent&&s.x>=-w.early&&s.x<=w.rough}
  }
  Object.assign(s,{step,press,force,cue,win,pace,canMove})
  const read={
    // Whether pressing now can do any good, for the look of the button.
    can:()=>s.phase==='hold'?canMove():s.phase==='ready'&&(!s.spent||s.slowed),
    label:()=>s.phase==='hold'||s.phase==='move'||s.phase==='back'?'Move up':k.verb,
    hint(){
      if(s.note&&!(s.noteOf==='wait'&&read.can()))return s.note
      if(s.phase==='hold')return canMove()?'Move up to the load line':'Wait here until the chair has passed'
      if(s.phase==='move')return 'Up to the load line'
      if(s.phase==='back')return 'Back to the wait line'
      if(s.phase==='ready')return s.queued?'Stand still. The liftie has the next '+one(kind):k.ask
      return ''
    }
  }
  for(const name in read)Object.defineProperty(s,name,{get:read[name],enumerable:true})
  return s
}
