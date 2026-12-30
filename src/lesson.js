// Lessons on the snow. A drill is data: what is set out on the piste, what
// is measured from the rider's own physics state, and what passes. The
// engine below is fed every physics tick and answers with the progress, the
// coach's next line (as a key: who says what is in saga.js) and pass or
// fail. A drill is set out three times down the hill, so a miss is tried
// again a little further on with something different said, and a lesson
// that still will not go can be moved on from. Pure: no DOM, no Three.js.
import {tick} from './physics.js'
import {clamp} from './trails.js'
const {abs,atan,atan2,max,min,sin,round}=Math

export const tries=3
// `at` is the technique stage a drill is ridden with (physics.js `stages`).
// Distances are metres down the piste, speeds m/s, slip is the share of a
// turn that is skidded (0 carved, 1 sideways) and `land` how hard the
// ground came up (0 to 1). `name`, `tip` and `ask` are [skis, board].
export const drills=Object.freeze({
  // Glide down to the box and stop inside it.
  stop:{kind:'stop',at:0,from:62,span:92,run:58,box:10,wide:4.2,mark:13,cap:5.6,
    name:['Snowplough stop','Side-slip stop'],tip:['Glide to the box and stop inside it','Slide to the box and stop inside it']},
  // Round the outside of four cones, one each way in turn.
  cones:{kind:'gates',at:0,from:58,span:100,lead:30,n:4,gap:15,off:1.9,wide:5.2,cap:7.4,
    name:['Snowplough turns','Falling leaf'],tip:['Round the outside of each cone','Round the outside of each cone']},
  // Six turns, one into the next, without stopping.
  link:{kind:'turns',at:1,from:70,span:190,n:6,swing:.34,flow:true,v:[0,10.5],wait:5,pace:[2.1,.9],
    name:['Linked plough turns','Heel and toe turns'],tip:['Six turns without stopping','Six turns without stopping']},
  // Skis together through the turn: no brake, and enough speed to let them run.
  match:{kind:'turns',at:2,from:80,span:210,n:6,swing:.3,flow:true,brake:false,v:[4.4,14.5],wait:5,pace:[1.9,.85],
    name:['Parallel turns','Linked turns'],tip:['Six turns, skis together, no braking','Six linked turns, no braking']},
  // Fast to the line, then sideways and stopped before the box runs out.
  hockey:{kind:'stop',at:2,from:58,span:135,run:52,box:24,wide:6,mark:0,v:[9,17],
    name:['Hockey stop','Heel-side stop'],tip:['Fast to the line, then stop in the box','Fast to the line, then stop in the box']},
  // Short turns down a corridor, in time.
  short:{kind:'turns',at:2,from:80,span:200,n:8,swing:.22,row:true,lane:5.2,beat:[.42,1.45],v:[3.5,16],wait:4,pace:[.92,1],
    name:['Short turns','Quick edge changes'],tip:['Eight short turns inside the poles','Eight quick turns inside the poles']},
  // Two clean arcs each way on the edge, with almost no skid.
  // In a row: a skidded one starts the count again.
  carve:{kind:'turns',at:3,from:110,span:290,n:4,swing:.26,row:true,brake:false,slip:.16,v:[8.5,99],wait:7,pace:[3.4,.62],
    name:['Carving','Carving'],tip:['Four clean arcs. No skidding','Four clean arcs. No skidding']},
  // A steeper pitch, and the speed kept down by the shape of the turns.
  steep:{kind:'turns',at:4,from:120,span:280,n:8,swing:.42,row:true,flow:true,v:[0,16.5],wait:4,pace:[1.7,1],
    name:['Speed control','Speed control'],tip:['Eight round turns under 60 km/h','Eight round turns under 60 km/h']},
  // The same shape of turn both ways: neither side quicker or shallower.
  even:{kind:'turns',at:2,from:80,span:230,n:6,swing:.3,flow:true,even:1.35,v:[0,14],wait:5,pace:[2.1,.85],
    name:['Both sides','Both edges'],tip:['Six turns, the same both ways','Six turns, the same both ways']},
  // Slow up to a roller, leave the ground and come down quietly.
  jump:{kind:'air',at:2,from:120,lead:95,zone:12,air:[.25,1.25],land:.66,v:[3,10.6],pop:2,
    name:['First jump','First jump'],tip:['Slow to the cone, jump, land softly','Slow to the cone, jump, land softly']},
  // A tuck held from one pair of flags to the next, with no braking and enough speed at the end.
  tuck:{kind:'hold',at:4,from:150,span:330,len:250,lapse:.45,v:[21,99],
    name:['The tuck','The tuck'],tip:['Hold the tuck from flags to flags','Hold the tuck from flags to flags']}
})
// What is said when the story gives no line of its own.
const plain={open:'',pass:'That is it.',again:'Again.',fall:'Up you get. Again.',over:'Past the box. Stop inside it.',short:'Not yet. The box is further down.',
  wide:'Too far out.',fast:'Too fast. Slow it down.',slow:'Faster than that.',early:'Too early.',inside:'Wrong side of the cone.',hit:'That was the cone.',
  stop:'Keep moving between turns.',stood:'You stood up.',straight:'Turn.',shallow:'Come further round.',brake:'No braking.',skid:'That one skidded.',late:'Quicker.',rush:'Finish each turn.',
  out:'Stay inside the poles.',uneven:'One side is not like the other.',few:'Not enough turns.',ground:'You did not leave the ground.',hard:'That landed hard.',float:'Too much air.',end:'That is the lesson area done.',
  deep:'That is the deep snow. Push off, and steer back onto the piste.'}

// Where the three tries stand on this piste, with what is set out at each.
// `marks` is for the picture: cones, poles, flags, lines and the coach.
export function layout(def,c,end=c.length){
  const out=[]
  const coach=(d,side=1)=>({type:'coach',d,x:c.center(d)+side*(c.half(d)-1.6)})
  if(def.kind==='air'){
    for(const roll of c.rolls){
      if(roll.d<def.from+def.lead||roll.d+40>end||out.length>=tries)continue
      const d0=roll.d-def.lead,x=roll.x
      out.push({d0,d1:roll.d+34,lip:roll.d,x,marks:[{type:'cone',d:roll.d-def.zone,x:x-3.2},{type:'cone',d:roll.d-def.zone,x:x+3.2},
        {type:'flag',d:roll.d+14,x:x-4.4,side:-1},{type:'flag',d:roll.d+14,x:x+4.4,side:1},coach(roll.d+8,x<c.center(roll.d)?1:-1)]})
    }
    return out
  }
  for(let i=0;i<tries;i++){
    const d0=def.from+i*def.span,d1=d0+def.span-8
    if(d1>end)break
    const s={d0,d1,marks:[]}
    if(def.kind==='hold')s.end=s.d1=d0+def.len
    if(def.kind==='stop'){
      s.box0=d0+def.run;s.box1=s.box0+def.box;s.mark=s.box0-def.mark
      s.cx=c.center((s.box0+s.box1)/2)
      const w=def.wide
      s.marks.push({type:'box',d0:s.box0,d1:s.box1,x:s.cx,w},coach(s.box1+3,i%2?-1:1))
      // A line to be fast at, for a stop that is made from speed.
      if(def.v)s.marks.push({type:'line',d:s.box0,x:s.cx,w:w+1.5})
      for(const k of [-1,1])s.marks.push({type:'pole',d:s.box0,x:s.cx+k*w},{type:'pole',d:s.box1,x:s.cx+k*w})
    }else if(def.kind==='gates'){
      s.gates=[]
      for(let n=0;n<def.n;n++){
        const d=d0+def.lead+n*def.gap,side=(n+i)%2?1:-1,x=c.center(d)+side*def.off
        s.gates.push({d,x,side})
        s.marks.push({type:'cone',d,x,red:side>0},{type:'flag',d,x:x+side*def.wide,side})
      }
      s.d1=s.gates.at(-1).d+10
      s.marks.push(coach(s.d1,i%2?-1:1))
    }else{
      // A practice lane: a pair of flags in and a pair out, and a corridor of poles where one is asked for.
      const lane=def.lane||min(c.half(d0),c.half(s.d1))-1.5
      for(const [d,type] of [[d0,'flag'],[s.d1,'flag']])for(const k of [-1,1])s.marks.push({type,d,x:c.center(d)+k*lane,side:k})
      if(def.lane)for(let d=d0+9;d<s.d1-4;d+=9)for(const k of [-1,1])s.marks.push({type:'pole',d,x:c.center(d)+k*lane})
      s.marks.push(coach(d0+def.span*.55,i%2?-1:1))
    }
    out.push(s)
  }
  return out
}

export class Drill{
  constructor(def,c,{board=false,end=c.length}={}){
    Object.assign(this,{def,c,board,state:'run',k:0,fails:0,fault:'',count:0,clock:9})
    this.stations=layout(def,c,end)
    this.of=def.kind==='gates'||def.kind==='turns'?def.n:1
    this.fresh()
  }
  // Everything that is counted within one try.
  fresh(){
    Object.assign(this,{count:0,g:0,told:{},rest:0,idle:0,marked:false,spoiled:'',early:false,side:0,arc:null,arcs:[],why:'',flew:false,flight:0,land:0,was:true,v0:0,pd:null,px:0,falls:null})
  }
  get station(){return this.stations[this.k]||null}
  // A line that does not end the try: said once a try, and never on top of another.
  warn(key){
    if(this.told[key]||this.clock<2.2)return
    this.told[key]=1;this.clock=0
    this.say={key,level:''}
  }
  miss(key){
    this.fails++;this.fault=key;this.k++
    this.clock=0
    if(this.fails>=tries||!this.station)this.state='fail'
    this.say={key,level:'bad',miss:true}
    this.fresh()
  }
  pass(){
    this.state='pass';this.clock=0
    this.say={key:'pass',level:'good'}
  }
  // One physics tick. Returns the state, and the key of a line when one is due.
  feed(r,u,dt){
    this.say=null
    const s=this.station
    if(this.state==='run'&&!s)this.state='fail'
    if(this.state==='run'){
      this.clock+=dt
      // A try starts a little above its markers; what happens between tries is not judged.
      // Stood still beside the piste: how to get out, and the try waits until then.
      const deep=r.contact&&r.speed<.55&&!(r.down>0)&&abs(r.x-this.c.center(r.d))>this.c.half(r.d)
      if(deep)this.warn('deep')
      else if(r.speed>2)this.told.deep=0
      if(r.d>=s.d0-6){
        this.falls??=r.falls
        if(r.falls>this.falls)this.miss('fall')
        else if(!deep||this.def.kind==='turns')this[this.def.kind](r,u,dt,s)
      }
      this.pd=r.d;this.px=r.x
    }
    return {state:this.state,say:this.say,count:this.count,of:this.of,fails:this.fails}
  }
  stop(r,u,dt,s){
    const def=this.def,d=r.d,side=abs(r.x-s.cx)
    if(def.v&&!this.marked&&u.brake&&d>s.d0+12)this.early=true
    if(!this.marked&&d>=s.mark){
      this.marked=true;this.v0=r.speed
      if(def.v&&r.speed<def.v[0]){this.spoiled=this.early?'early':'slow';this.warn(this.spoiled)}
      else if(def.v&&r.speed>def.v[1]){this.spoiled='fast';this.warn('fast')}
      else if(def.cap&&r.speed>def.cap&&!u.brake)this.warn('fast')
    }
    if(d>s.box1+1.2)return this.miss(side>def.wide?'wide':'over')
    const still=r.speed<.55&&r.contact&&!(r.down>0)
    this.rest=still?this.rest+dt:0
    if(this.rest>.45){
      if(d<s.box0-.4){
        // Stopped short. Let go and it glides on; sat there, the try is over.
        // Braked away before a line that wanted speed: that is what to hear.
        const why=this.early?'early':'short'
        this.warn(why)
        if(this.rest>7)this.miss(why)
      }else if(side>def.wide){this.warn('wide');if(this.rest>7)this.miss('wide')}
      else if(this.spoiled)this.miss(this.spoiled)
      else{this.count=1;this.pass()}
    }
  }
  gates(r,u,dt,s){
    const def=this.def,g=s.gates[this.g]
    if(def.cap&&r.speed>def.cap)this.warn('fast')
    if(!g||this.pd==null||!(this.pd<g.d&&r.d>=g.d))return
    const k=clamp((g.d-this.pd)/(r.d-this.pd||1)),x=this.px+(r.x-this.px)*k,out=(x-g.x)*g.side
    if(abs(x-g.x)<.42)return this.miss('hit')
    if(out<0)return this.miss('inside')
    if(out>def.wide)return this.miss('wide')
    this.g++;this.count=this.g
    if(this.g>=s.gates.length)this.pass()
  }
  turns(r,u,dt,s){
    const def=this.def,c=this.c
    if(r.d>s.d1)return this.miss(this.why||'few')
    const rel=r.yaw-c.direction(r.d),moving=r.contact&&!(r.down>0)
    if(def.flow){
      this.rest=r.speed<.8?this.rest+dt:0
      if(this.rest>.7&&(this.count||this.rest>3)){
        if(this.count){this.count=0;this.arcs=[];this.why='stop'}
        this.warn('stop')
      }
    }
    if(def.v[1]<90&&r.speed>def.v[1]){
      this.warn('fast');this.why='fast'
      if(this.arc)this.arc.bad='fast'
      if(def.row){this.count=0;this.arcs=[]}
    }
    const a=this.arc
    if(a&&moving){
      a.t+=dt;a.peak=max(a.peak,abs(rel));a.slip+=r.slip*dt;a.v+=r.speed*dt
      if(u.brake)a.braked=true
      if(def.lane&&abs(r.x-c.center(r.d))>def.lane)a.out=true
    }
    const side=rel>.1?1:rel<-.1?-1:0
    if(side&&side!==this.side&&moving){
      if(a)this.judge(a)
      this.side=side
      this.arc={side,t:0,peak:0,slip:0,v:0,braked:false,out:false,bad:''}
    }
    this.idle+=dt
    if(this.idle>def.wait&&r.speed>2&&this.state==='run'){this.idle=0;this.told.straight=0;this.warn('straight')}
  }
  // One arc, from the heading crossing the fall line to its crossing back.
  judge(a){
    const def=this.def
    if(a.peak<def.swing){
      if(a.peak>.17&&a.t>.35)this.warn('shallow')
      return
    }
    const slip=a.slip/a.t,v=a.v/a.t
    const bad=a.bad||(def.brake===false&&a.braked?'brake':def.slip&&slip>def.slip?'skid':v<def.v[0]?'slow':
      def.beat&&a.t>def.beat[1]?'late':def.beat&&a.t<def.beat[0]?'rush':a.out?'out':'')
    this.idle=0
    if(bad){
      this.told[bad]=0
      this.warn(bad);this.why=bad
      if(def.row){this.count=0;this.arcs=[]}
      return
    }
    this.arcs.push(a)
    this.count=this.arcs.length
    if(this.count<def.n)return
    if(def.even){
      // Time spent in the turns each way. A guarded side is hurried through.
      const sum=k=>this.arcs.filter(b=>b.side===k).reduce((n,b)=>n+b.t*b.peak,0)/max(1,this.arcs.filter(b=>b.side===k).length)
      const l=sum(-1),rt=sum(1)
      if(max(l,rt)>def.even*max(.01,min(l,rt))){
        this.weak=l<rt?-1:1
        this.count=0;this.arcs=[];this.why='uneven';this.told.uneven=0
        this.warn('uneven')
        return
      }
    }
    this.pass()
  }
  air(r,u,dt,s){
    const def=this.def,d=r.d
    if(!this.marked&&d>=s.lip-def.zone){
      this.marked=true;this.v0=r.speed
      if(r.speed>def.v[1]){this.spoiled='fast';this.warn('fast')}
      else if(r.speed<def.v[0]){this.spoiled='slow';this.warn('slow')}
    }
    if(this.marked&&d<s.lip+26){
      if(!r.contact){this.flight=max(this.flight,r.air);this.flew=this.flew||r.air>.12}
      // The thump is read as the feet come back to the snow.
      if(r.contact&&!this.was)this.land=max(this.land,r.land)
      this.was=r.contact
    }
    if(d>=s.lip+26&&r.contact){
      if(this.spoiled)return this.miss(this.spoiled)
      if(this.flight<def.air[0])return this.miss('ground')
      if(this.land>def.land)return this.miss('hard')
      if(this.flight>def.air[1])return this.miss('float')
      this.count=1;this.pass()
    }
  }
  hold(r,u,dt,s){
    const def=this.def,d=r.d
    if(d<s.d0)return
    if(d>=s.end){
      if(r.speed<def.v[0])return this.miss('slow')
      this.count=1
      return this.pass()
    }
    if(u.brake)return this.miss('brake')
    // Up out of the tuck for longer than a bump takes.
    this.rest=r.tuck<.5?this.rest+dt:0
    if(this.rest>(d<s.d0+14?1.2:def.lapse))this.miss('stood')
  }
  // A few words for the counter beside the clock.
  progress(r){
    const def=this.def,s=this.station,tryNo=this.fails&&this.state==='run'?'Try '+(this.fails+1)+' of '+tries+' · ':''
    if(this.state==='pass')return 'Passed'
    if(this.state==='fail'||!s)return 'Not this time'
    if(def.kind==='stop'){
      const left=round(s.box0-r.d)
      return tryNo+(left>0?(def.v?'Line':'Box')+' in '+left+' m':r.d<=s.box1?'In the box':'Past the box')
    }
    if(def.kind==='gates')return tryNo+'Cone '+min(this.g+1,this.of)+' of '+this.of
    if(def.kind==='turns')return r.d<s.d0?tryNo+'Flags in '+round(s.d0-r.d)+' m':tryNo+'Turn '+min(this.count+1,this.of)+' of '+this.of
    if(def.kind==='hold')return r.d<s.d0?tryNo+'Flags in '+round(s.d0-r.d)+' m':tryNo+'Tuck · '+max(0,round(s.end-r.d))+' m'
    const left=round(s.lip-r.d)
    return tryNo+(left>0?'Jump in '+left+' m':'Landing')
  }
}

const words=(item,key,board)=>(board?item.board?.[key]:null)??item.say?.[key]??plain[key]??''
// All a coach can say in a lesson, on skis and on a board.
export const coachLines=item=>[...new Set([false,true].flatMap(board=>[...new Set([...Object.keys(plain),...Object.keys(item.say||{}),...Object.keys(item.board||{})])].flatMap(key=>words(item,key,board))))].filter(Boolean)
// A lesson as a run: it steps the rider with the ordinary physics, feeds
// the drill and hands the coach's lines to the HUD. Same shape as the work
// runs in work.js. `item` is the story's lesson; its `say` holds the lines
// for each key, a string or a list to take a different one each try, and
// `board` the ones that differ on a snowboard. `area` keeps the tries
// above that share of the piste.
export class LessonRun{
  constructor(c,item,{board=false,who=item.who||''}={}){
    this.kind='lesson'
    this.c=c;this.item=item;this.board=!!board;this.who=who
    this.def=drills[item.lesson]
    this.drill=new Drill(this.def,c,{board,end:item.area?c.length*item.area-12:c.length})
    this.name=this.def.name[+this.board]
    this.tip=this.def.tip[+this.board]
    this.failed='';this.last='';this.over=0;this.opened=false
  }
  begin(r){
    this.r=r
    // A lesson is where the next stage is first ridden.
    if(r.tech>=0&&r.tech<this.def.at)r.tech=this.def.at
    return this
  }
  // The words for a key: the story's own for this sport, or the plain ones.
  line(key,n=0){
    const own=words(this.item,key,this.board)
    return Array.isArray(own)?own[n%own.length]:own
  }
  speak(key,level,emit,n=0){
    const text=this.line(key,n)
    if(!text)return 0
    const seconds=clamp(1.6+text.length*.055,2.4,5.2)
    this.last=text
    emit('work',{text:(this.who?this.who+': ':'')+text,voice:this.item.coach&&[this.item.coach,text],level,seconds})
    return seconds
  }
  get passed(){return this.drill.state==='pass'}
  // `misses` is the tries it took: a lesson is done properly on any of the three.
  result(){return {finished:this.passed,misses:this.drill.fails,time:this.r.time}}
  score(){return {success:this.passed,stars:this.passed?3-min(2,this.drill.fails):0,detail:this.summary()}}
  summary(){return this.passed?this.name+(this.drill.fails?': passed on try '+(this.drill.fails+1):': passed first time'):this.name+': not yet'}
  report(){return {kind:'lesson',fails:this.drill.fails,passed:this.passed}}
  hud(r){return this.drill.progress(r)}
  tick(r,c,u,dt,assist=true,emit=()=>{},o=null){
    if(r.ended)return
    tick(r,c,u,dt,assist,emit,o)
    if(this.over>0){
      if((this.over-=dt)<=0){r.ended=true;r.result=0}
      return
    }
    // The first instruction waits for the start to clear.
    if(!this.opened&&r.time>2.7){this.opened=true;this.speak('open','',emit)}
    const d=this.drill,was=d.fails,out=d.feed(r,u,dt)
    const said=out.say&&this.speak(out.say.key,out.say.level,emit,out.say.miss?was:d.k)
    if(out.state!=='run'){
      this.over=out.state==='pass'?1.5:2.4
      if(out.state==='fail')this.failed=this.line(d.fault,was)||plain.again
    }else if(out.say?.miss)this.again=said
    // After a miss, a word about the next one once the first has been heard.
    if(this.again>0&&(this.again-=dt)<=0&&d.state==='run')this.speak('again','',emit,d.fails-1)
  }
  // The finish panel of an ordinary run, rewritten. The story's own panel follows it.
  debrief(panel){
    const title=panel.querySelector('h2'),total=panel.querySelector('.total h1')
    if(title)title.textContent=this.passed?'Lesson passed':'Not yet'
    if(total){total.textContent=this.name;total.className='words'}
    panel.querySelector('.medal-line')?.remove()
    const line=panel.ownerDocument.createElement('p')
    line.className='penalty'
    line.textContent=this.passed?this.summary():(this.who?this.who+': ':'')+this.failed
    panel.querySelector('.total')?.after(line)
    // Three tries gone: the story can go on without this one (moveOn below).
    if(!this.passed)panel.querySelector('[data-do="restart"]')?.insertAdjacentHTML('afterend','<button type="button" data-do="move-on" class="glass"><span>Move on</span></button>')
  }
  // A scripted rider that does the drill properly, for tests and for setting the marks.
  // care 0 just rides down the middle.
  pilot(r,care=1){
    // Down in the snow (crash.js) it holds a control to get up and walk to its skis.
    if(r.crash)return {steer:1,brake:false,tuck:false,jump:false}
    const c=this.c,def=this.def,d=this.drill,s=d.station||d.stations.at(-1)
    const to=(x,look=18)=>clamp(atan((x-r.x)/look)*2.4-(r.yaw-c.direction(r.d))*1.3,-1,1)
    const u={steer:to(c.center(r.d+18)),brake:false,tuck:false,jump:false}
    if(!care||!s||d.state!=='run')return u
    if(def.kind==='stop'){
      u.steer=to(s.cx)
      const need=r.speed*r.speed/15+.25*r.speed
      u.brake=def.v?r.d>=s.box0+.5:r.d+need>=s.box0+def.box*.45
      if(r.d>s.box1)u.brake=false
    }else if(def.kind==='gates'){
      const g=s.gates[d.g]
      if(g)u.steer=clamp(atan2(g.x+g.side*2.2-r.x,max(3,g.d-r.d))*2-(r.yaw-c.direction(r.d))*.5,-1,1)
      u.brake=r.speed>def.cap-.8
    }else if(def.kind==='turns'){
      const [period,amp]=def.pace
      if(r.d>=s.d0-4){
        const wave=sin((r.time-(this.t0??=r.time))*Math.PI/period)
        const home=clamp((c.center(r.d+12)-r.x)/(def.lane||c.half(r.d)),-1,1)
        u.steer=clamp((def.slip?wave:Math.sign(wave))*amp+home*(def.lane?.55:.35),-1,1)
        u.brake=def.brake!==false&&def.v[1]<90&&r.speed>def.v[1]-2.6
      }else{this.t0=undefined;u.brake=def.v[1]<90&&r.speed>def.v[1]-2.6}
    }else if(def.kind==='hold'){
      u.tuck=r.d>=s.d0-30
    }else{
      u.steer=to(s.x,14)
      u.tuck=!!def.tuck&&r.d<s.lip+30
      u.brake=def.v[1]<90&&r.speed>def.v[1]-1.6&&r.d<s.lip-1
      u.jump=r.contact&&r.d>=s.lip-def.pop&&r.d<s.lip-def.pop+1.2&&!d.flew
    }
    return u
  }
}
// The lesson a story item asks for, or null. The item's `who` is the coach's name as it is shown.
export const startLesson=(item,c,r,board)=>item?.lesson&&drills[item.lesson]?new LessonRun(c,item,{board}).begin(r):null

// Riding the lift is a lesson too. The timing is boarding.js; this is only
// what the story makes of it. Nobody is left at the bottom, so it always
// passes: clean and first time is done properly, anything else will do.
export function liftResult(m){
  const clean=!!m&&(m.grade==='perfect'||m.grade==='good')&&!m.misses&&!m.slowed
  return {finished:true,misses:clean?0:tries,falls:0,hits:0,grade:m?.grade||'helped',clean}
}
// Moving on from a lesson that will not go: it counts, as scraped through.
export const movedOn=()=>({finished:true,misses:tries,falls:0,hits:0,moved:true})
// The story's lesson after a failed run, closed as moved on. `story` is a
// career from career.js; true when it is now at the lesson's debrief.
export function moveOn(story){
  const v=story.view(),it=v.item
  if(it?.type!=='job'||!it.lesson||v.stage!=='fail')return false
  return story.finish(story.begin(it),movedOn()).status==='done'
}
// The same for the lift lesson, with what boarding.js made of the boarding.
export function liftDone(story,m){
  const v=story.view(),it=v.item
  if(it?.type!=='job'||it.lesson!=='lift')return false
  return story.finish(story.begin(it),liftResult(m)).status==='done'
}
