// Free roam: somebody on the piste may need you. One small job per run at most, offered over the radio or the phone, and
// a no or no answer at all ends it. Pure: no DOM and no Three.js.
import {tick} from './physics.js'
const {hypot,abs,min,max,sign}=Math

export const jobsKey='alpineworld.sidejobs.v1'
export const kinds=['hurt','child','lost','photo','net']
// Who calls, what they ask, what you are told on yes, at the end, and when it did not work out.
export const lines={
  hurt:['Patrol radio','Skier down on your run, sore knee. Can you bring the sled?','Thank you. Look for the crossed skis','Medics have them. Good hands','No harm done. Patrol takes it from here'],
  child:['Ski school','One of ours is alone at the side of your run. Can you lead her down?','Stop beside her. She will follow your track','She is back with her class. Thank you','We have sent a teacher up for her'],
  lost:['Phone','I lost my {thing} further up. Could you bring it down to me?','It is by the little flag. Ski right over it','My {thing}! You are a star','Never mind. I will walk back up'],
  photo:['Phone','I am at the side with my camera. Would you give me one clean jump?','Jump where the flags are, and land it','Got it. That one goes on the wall','Missed it. Another day'],
  net:['Patrol radio','Can you check a safety net for us on the way down?','Ski slowly along the net by the patroller','Net is sound. Thank you','All right. We will look at it tonight']
}
const near={stop:7,slow:3,give:9}
const pace=9                 // m/s, what a child in a snowplough can hold
const shot={before:45,after:40,air:.45,hold:.7} // metres round the photographer, seconds in the air, seconds on your feet after it
const inspect=8              // m/s along the net

// A place at the edge of the piste with nothing solid on it.
function place(c,d,side){
  for(let k=0;k<12;k++,d+=5){
    const x=c.center(d)+side*(c.half(d)-1.8)
    if(!c.solids?.some(o=>hypot(o.x-x,o.d-d)<1.6+hypot(o.hx||0,o.hz||0)))return {x,d,side}
  }
  return {x:c.center(d)+side*(c.half(d)-1.8),d,side}
}
// The first long enough net beside the middle of the run: its uphill end, its length and the side it is on.
function netOn(c){
  // A piste with a fence of its own (piste-looks.js) has no net.
  if(c.look?.fence)return null
  const all=(c.solids||[]).filter(o=>o.kind==='net'&&o.d>c.length*.3&&o.d<c.length*.85&&abs(o.x-c.center(o.d))<c.half(o.d)+4).sort((a,b)=>a.d-b.d)
  for(const side of [-1,1]){
    let run=[]
    for(const o of all.filter(o=>sign(o.x-c.center(o.d))===side)){
      if(run.length&&o.d-run.at(-1).d>6)run=[]
      run.push(o)
      if(o.d-run[0].d>=18)return {d0:run[0].d,d1:o.d,x:run[0].x,side,run}
    }
  }
  return null
}

export class SideJob{
  // `n` counts the offers so far and changes the side and the thing; `rescue` makes a RescueRun (rescue.js draws, this file does not).
  constructor(c,kind,n=0,rescue){
    Object.assign(this,{c,kind,n,phase:'wait',time:0,told:0,side:n&1?1:-1,thing:Math.floor(n/kinds.length)&1?'ski':'glove'})
    const L=c.length
    if(kind==='hurt'){this.rescue=rescue(c);this.at=this.rescue.site}
    if(kind==='child'){
      this.at=place(c,L*.32,this.side)
      this.kid={x:this.at.x,d:this.at.d,q:[this.at.x,this.at.d+1],speed:0}
      this.track=[[this.at.x,this.at.d]]
      this.home=place(c,L+16,this.side)
    }
    if(kind==='lost'){
      const d=L*.32
      this.at={x:c.center(d)+this.side*c.half(d)*.45,d,side:this.side};this.owner=place(c,L*.6,-this.side)
    }
    if(kind==='photo'){
      // On the crest of a roller, where there is something to jump off.
      const roll=c.rolls?.find(r=>r.d>L*.35&&r.d<L*.85)
      this.at=place(c,roll?.d??L*.5,roll?-sign(roll.x)||1:this.side)
    }
    if(kind==='net'){
      const f=this.fence=netOn(c)
      if(f)this.at={x:f.x-f.side*2.6,d:f.d0-3,side:f.side}
      this.seen=0
    }
  }
  get who(){return lines[this.kind][0]}
  say(i){return lines[this.kind][i].replace('{thing}',this.thing)}
  // For the line under the name of the roam: who is next, and how far.
  hud(r){
    if(this.phase!=='go')return ''
    const to=(name,p)=>name+' · '+(p.d>r.d?Math.round(p.d-r.d)+' m':'here')
    if(this.kind==='hurt')return this.rescue.phase==='carry'&&r.speed<1?'Hold Tuck to push off':this.rescue.hud(r)
    if(this.kind==='child')return this.met?to('Ski school',this.home)+(r.d-this.kid.d>50?' · wait for her':''):to('Child',this.at)
    if(this.kind==='lost')return this.held?to('Owner',this.owner):to(this.thing==='ski'?'Ski':'Glove',this.at)
    return to(this.kind==='photo'?'Photographer':'Net',this.at)
  }
  answer(yes){
    if(this.phase!=='offer')return false
    this.phase=yes?'go':'over'
    return yes
  }
  end(good,emit){
    this.phase=good?'done':'over'
    emit('work',{text:this.say(good?3:4),level:good?'good':'',seconds:3})
  }
  // In place of the ordinary physics tick of a roam: the same ride, with the job looking on.
  tick(r,c,u,dt,assist,emit=()=>{},prefs=null){
    const top=r.top,falls=r.falls
    // The sled is in the rider's hands until they stop at the base; then the medics have it.
    const towing=this.rescue&&(this.phase==='go'||this.phase==='done')&&!this.left
    if(towing){
      this.rescue.tick(r,c,u,dt,assist,(name,v)=>{if(name!=='work'||this.phase==='go'&&!this.rescue.failed)emit(name,v)},prefs)
      // On the way to the casualty the rescue keeps the top speed for itself.
      r.top=max(top,r.top,this.rescue.approach)
      // Never quite still while the sled is loaded, or the roam would park the rider there (roam.js).
      if(this.rescue.phase==='load')r.speed=.001
      if(this.rescue.failed){r.ended=false;this.left={...r}}
    }else tick(r,c,u,dt,assist,(name,v)=>{if(name==='land')this.air=v;emit(name,v)},prefs)
    this.time+=dt
    const {at,phase}=this,ahead=at.d-r.d
    if(phase==='wait'){
      if(ahead<130)this.phase='over'
      else if(r.d>45&&this.time>3){this.phase='offer';this.time=0}
    }else if(phase==='offer'){if(this.time>14||ahead<90)this.phase='over'}
    else if(phase==='go')this[this.kind](r,dt,emit,ahead,r.falls>falls)
    if(phase==='done'&&this.rescue&&!this.left&&r.speed<.6)this.left={...r}
    if(this.met)this.follow(r,dt)
  }
  hurt(r,dt,emit){
    if(this.rescue.failed)this.end(false,emit)
    // A few metres on, or the lift base message (main.js) would cover the thanks.
    else if(this.rescue.phase==='carry'&&r.d>=this.c.length+(r.speed<.6?0:8))this.end(true,emit)
  }
  child(r,dt,emit,ahead){
    if(!this.met){
      if(hypot(r.x-this.at.x,ahead)<near.stop&&r.speed<near.slow){
        this.met=true
        emit('work',{text:'Ski on gently. She keeps to your track',level:'good',seconds:3})
      }else if(ahead<-45)this.end(false,emit)
      return
    }
    if(this.kid.d>=this.c.length)return this.end(true,emit)
    const gap=r.d-this.kid.d
    if(gap>70&&!this.told){this.told=1;emit('work',{text:'Wait for her',level:'',seconds:2})}
    if(gap<30)this.told=0
  }
  follow(r,dt){
    const k=this.kid,last=this.track.at(-1)
    // Back at the base she goes to her teacher.
    if(this.phase==='done'){r=this.home;this.track=[[k.x,k.d],[r.x-r.side*4,r.d-3]]}
    else if(hypot(r.x-last[0],r.d-last[1])>=1)this.track.push([r.x,r.d])
    // A few metres behind, never faster than she can, and stopping when you stop.
    const gap=hypot(r.x-k.x,r.d-k.d)
    k.speed+=(min(pace,max(0,gap-5)*.9)-k.speed)*min(1,2*dt)
    let go=k.speed*dt
    while(go>0&&this.track.length>1){
      const [x,d]=this.track[1],far=hypot(x-k.x,d-k.d)
      if(far>.01)k.q=[k.x+(x-k.x)/far,k.d+(d-k.d)/far]
      if(far>go){k.x+=(x-k.x)*go/far;k.d+=(d-k.d)*go/far;break}
      k.x=x;k.d=d;go-=far;this.track.shift()
    }
  }
  lost(r,dt,emit,ahead){
    if(!this.held){
      if(hypot(r.x-this.at.x,ahead)<2.6&&r.contact){this.held=true;emit('work',{text:'You have the '+this.thing+'. The owner is waiting further down on the '+(this.owner.side<0?'left':'right'),level:'good',seconds:3.5})}
      else if(ahead<-40)this.end(false,emit)
      return
    }
    const left=this.owner.d-r.d
    if(left<160&&!this.told){this.told=1;emit('work',{text:'Owner ahead on the '+(this.owner.side<0?'left':'right')+'. Stop beside them',level:'',seconds:3})}
    if(hypot(r.x-this.owner.x,left)<near.give&&r.speed<near.slow)this.end(true,emit)
    else if(left<-40)this.end(false,emit)
  }
  photo(r,dt,emit,ahead,fell){
    const inside=ahead<shot.before&&ahead>-shot.after
    if(this.air>=shot.air&&inside)this.clean=shot.hold
    this.air=0
    if(fell)this.clean=0
    if(this.clean>0&&(this.clean-=dt)<=0)this.end(true,emit)
    else if(!(this.clean>0)&&ahead<-shot.after-6)this.end(false,emit)
  }
  net(r,dt,emit){
    const {d0,d1,side,run}=this.fence,o=run.reduce((a,b)=>abs(b.d-r.d)<abs(a.d-r.d)?b:a)
    if(r.d>d0-2&&r.d<d1+2&&(o.x-r.x)*side<8.5){
      if(r.speed<inspect)this.seen+=r.speed*dt
      else if(!this.told){this.told=1;emit('work',{text:'Slower along the net',level:'',seconds:1.8})}
    }
    if(this.seen>=(d1-d0)*.6)this.end(true,emit)
    else if(r.d>d1+15)this.end(false,emit)
  }
}

// What stamps open, beside every colour that was always there: [where it goes (rider.js colors), name, colour, stamps].
export const extras=[
  ['jacket','Rosehip','#b8235f',1],['deck','Mint','#7deec0',2],['helmet','Plum','#5b2b6c',3],['pants','Moss','#4c6a3a',4],['goggles','Rose gold','#f0a287',5],
  ['pack','Lilac','#b49be0',6],['jacket','Saffron','#dc9f27',8],['deck','Cherry','#c2003c',10],['helmet','Morning sky','#8fd0f5',12],['pants','Night plum','#4a2a50',14],
  ['goggles','Lagoon','#009fa6',17],['jacket','Sea foam','#8edabf',20],['deck','Black ice','#171f2b',25]
]
const known=(o,stamps)=>Object.fromEntries(Object.entries(o||{}).filter(([k,i])=>extras[i]?.[0]===k&&extras[i][3]<=stamps))

// The call, with the game's own button classes. No answer is a no.
export const sideCard=j=>`<div class="panel" style="padding:12px 16px;text-align:center">
  <b>${j.who}</b><p style="margin:4px 0 10px">${j.say(1)}</p>
  <button type="button" class="primary" data-do="side-yes">Yes (Y)</button> <button type="button" class="glass" data-do="side-no">Not now (N)</button></div>`

// The jobs of free roam. Its own key, and nothing else is ever written.
export function createSideJobs(storage,rescue){
  const count=v=>Number.isInteger(v)&&v>=0&&v<1e9?v:0
  let saved={}
  try{saved=JSON.parse(storage.getItem(jobsKey))||{}}catch{}
  const state={next:count(saved.next),done:Object.fromEntries(kinds.map(k=>[k,count(saved.done?.[k])]))}
  const stamps=()=>kinds.reduce((n,k)=>n+state.done[k],0)
  // What is worn of the extras, on skis and on the board. The game's own saved look is never touched.
  state.worn=[0,1].map(b=>known(saved.worn?.[b],stamps()))
  const save=()=>{try{storage.setItem(jobsKey,JSON.stringify(state))}catch{}}
  let job=null
  return {
    state,
    get job(){return job},
    // A new run: the next kind in turn that this piste has room for.
    begin(c){
      let n=state.next
      do job=new SideJob(c,kinds[n%kinds.length],n++,rescue);while(!job.at)
      return job
    },
    stop(){job=null},
    get stamps(){return stamps()},
    get next(){return extras.find(e=>e[3]>stamps())},
    worn:(board,k)=>extras[state.worn[+board][k]],
    // The look to draw: the chosen one, with the extra colours over it (rider.js reads `extra`).
    dress:(look,board)=>({...look,extra:Object.fromEntries(Object.entries(state.worn[+board]).map(([k,i])=>[k,extras[i][2]]))}),
    putOn(board,i){
      const e=extras[i]
      if(!e||e[3]>stamps())return false
      state.worn[+board][e[0]]=i;save()
      return true
    },
    // Back to the ordinary colour of one thing, or of all.
    takeOff(board,k){
      const w=state.worn[+board]
      if(k?!(k in w):!Object.keys(w).length)return
      if(k)delete w[k];else state.worn[+board]={}
      save()
    },
    answer(yes){return !!job?.answer(yes)},
    tick(...a){
      if(!job)return tick(...a)
      const before=job.phase
      job.tick(...a)
      if(job.phase===before)return
      if(job.phase==='offer'){state.next=job.n+1;save()}
      if(job.phase==='done'){
        state.done[job.kind]++;save()
        const open=extras.find(e=>e[3]===stamps())
        job.stamped='Stamp '+stamps()+' on your lift pass'+(open?' · New colour: '+open[1]:'')
      }
    }
  }
}

// The rows the lift pass and the rider editor get (ui.js).
export const stampRow=jobs=>`<h3>Stamps</h3><p>${jobs.stamps?'<b>'+jobs.stamps+(jobs.stamps===1?' stamp':' stamps')+'</b> for helping out in free roam.':'Help somebody in free roam and your pass gets a stamp.'}${jobs.next?' '+jobs.next[1]+' opens at '+jobs.next[3]+'.':' Every extra colour is open.'}</p>`
export const extraSwatches=(jobs,board,k)=>extras.map((e,i)=>{
  if(e[0]!==k)return ''
  const open=e[3]<=jobs.stamps,on=jobs.worn(board,k)===e,what=e[1]+(open?'':' · '+e[3]+(e[3]===1?' stamp':' stamps'))
  return `<button type="button" class="swatch" aria-label="${what}" title="${what}" data-do="extra:${i}" style="--paint:${e[2]};${open?'':'opacity:.4;color:#fff;font-weight:800;font-size:.7em'}" aria-pressed="${on}" ${open?'':'disabled'}>${on?'✓':open?'':e[3]}</button>`
}).join('')
