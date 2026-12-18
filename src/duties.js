// The four co-op jobs that are done on skis or a board with nothing in tow:
// ski school, the patrol sweep, lift supplies and the snow survey. Each wraps
// the ordinary rider physics, counts what its job is judged on, and has the
// same shape as the snowcat and rescue runs in work.js. Pure: runs in node.
import {tick} from './physics.js'
import {clamp} from './trails.js'
import {roles,marks,posts,routePlan,sides,reportWork,checkpoint} from './resort.js'
const {abs,atan,sin}=Math

export const dutyKinds=['school','scout','supplies','survey']
export class DutyRun{
  constructor(c,kind,seed=0){
    this.kind=kind
    this.c=c
    this.seed=seed>>>0
    this.plan=routePlan(this.seed)
    this.posts=posts(c.length).map((d,i)=>{
      const side=this.plan[i]==='L'?-1:1
      return {d,side,x:c.center(d)+side*c.half(d)*.55,passed:0}
    })
    this.tally={path:'',hits:0,hard:0,powder:0,arcs:0}
    // The last turn that counted, and how far the edge has swung since.
    this.side=0;this.swing=0;this.told=0
    this.failed=''
    this.tip={school:'Round, steady turns. The class follows your line',scout:'Posts: '+sides(this.plan),
      supplies:'Spare parts on your back. No knocks',survey:'Ride the fresh snow at the edges'}[kind]
  }
  begin(r){this.r=r;return this}
  report(){return checkpoint(this)}
  score(){return reportWork(this.kind,this.seed,this.report(),[])}
  result(){const s=this.score();return {finished:s.success,stars:s.stars,jolts:this.tally.hits+this.tally.hard,time:this.r.time}}
  summary(){return this.score().detail}
  hud(r){
    const t=this.tally
    if(this.kind==='school')return t.arcs+' / '+marks.school[0]+' turns'+(r.speed>marks.classSpeed[1]?' · too fast':'')
    if(this.kind==='scout'){
      const next=this.posts[t.path.length]
      return next?'Post '+(t.path.length+1)+' · '+(next.side<0?'left':'right')+' · '+Math.max(0,Math.round(next.d-r.d))+' m':'Posts checked'
    }
    if(this.kind==='supplies')return 'Cargo · '+(t.hits+t.hard)+' / '+marks.knocks+' knocks'
    return Math.floor(t.powder)+' / '+marks.survey[0]+' m sampled'
  }
  tick(r,c,u,dt,assist=true,emit=()=>{},o=null){
    if(r.ended)return
    const t=this.tally
    const hear=(name,value)=>{
      if(name==='land'&&value>marks.hard){t.hard++;this.knock('Hard landing',emit)}
      if(name==='bank'||name==='tree'||name==='fall'){t.hits++;this.knock(name==='fall'?'Fall':name==='tree'?'Tree':'Into the bank',emit)}
      emit(name,value)
    }
    tick(r,c,u,dt,assist,hear,o)
    const off=r.x-c.center(r.d)
    // A post is checked from whichever half of the piste the rider passes it on.
    while(t.path.length<3&&r.d>=this.posts[t.path.length].d){
      const post=this.posts[t.path.length],side=off<0?-1:1
      post.passed=side===post.side?1:-1
      t.path+=side<0?'L':'R'
      if(this.kind==='scout')emit('work',{text:post.passed>0?'Post '+t.path.length+' checked':'Post '+t.path.length+' missed · wrong side',level:post.passed>0?'good':'bad',seconds:1.4})
    }
    const moving=r.contact&&!(r.down>0)
    // Fresh snow lies where the groomer has not been: along both edges.
    if(moving&&r.speed>1.5&&abs(off)>c.half(r.d)*marks.edge){
      t.powder+=r.speed*dt
      if(this.kind==='survey'&&!this.told&&t.powder>=marks.survey[0]){this.told=1;emit('work',{text:'Enough samples. Keep going for a better survey',level:'good',seconds:2})}
    }
    // A class turn: the edge goes firmly over to the other side at a
    // speed beginners can hold.
    const slow=r.speed>=marks.classSpeed[0]&&r.speed<=marks.classSpeed[1]
    if(moving&&abs(r.edge)>.3){
      const side=Math.sign(r.edge)
      if(side!==this.side){
        if(this.side&&slow&&this.swing>.55)t.arcs++
        this.side=side;this.swing=0
      }
    }
    if(moving&&slow)this.swing+=dt
  }
  knock(text,emit){
    if(this.kind!=='supplies')return
    const n=this.tally.hits+this.tally.hard
    emit('work',{text:text+' · knock '+n,level:'bad',seconds:1.3})
  }
  // A scripted rider for tests and for setting the limits. care 1 does the
  // job properly, care 0 just rides.
  pilot(r,care=1){
    // Down in the snow (crash.js) it holds a control to get up and walk to its skis.
    if(r.crash)return {steer:1,brake:false,tuck:false,jump:false}
    const c=this.c,look=18,d=r.d+look,k=this.kind
    let aim=c.center(d),brake=false
    if(care&&k==='school')aim+=c.half(d)*.5*sin(r.time*2.1)
    if(care&&k==='survey')aim+=c.half(d)*.8*(sin(r.d*.0025+this.seed)>0?1:-1)
    if(care&&k==='scout'){
      const next=this.posts[this.tally.path.length]
      if(next&&next.d-r.d<140)aim+=next.side*c.half(d)*.5
    }
    if(care&&(k==='school'||k==='supplies'))brake=r.speed>(k==='school'?10.5:15)
    return {steer:clamp(atan((aim-r.x)/look)*2.4-r.yaw*1.3,-1,1),brake,tuck:false,jump:false}
  }
}
