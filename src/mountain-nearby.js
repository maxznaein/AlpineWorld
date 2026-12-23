// Acoustic readout of the crowd and cabin poses already drawn. Nothing here
// advances a skier, moves a door, or queries the course height field.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
export const sideOf=(dx,dd,right)=>clamp((dx*(right?.[0]??1)-dd*(right?.[2]??0))/Math.max(2,Math.hypot(dx,dd)),-.94,.94)
export class NearMountain{
  constructor(){this.reset()}
  reset(){
    this.tracks=null;this.doors=null;this.nearLift=null;this.nextChat=0;this.t=-Infinity;this.hold=0
  }
  // Both sources are sampled at most 12 Hz, with the same world clock as the
  // image. near[] is the renderer's pre-sorted working set, not the entire town.
  sample(world,r,aboard,station,emit){
    const t=world.time
    if(!Number.isFinite(t))return
    if(this.worldLift!==world.lift||t<this.t||t-this.t>1){this.reset();this.worldLift=world.lift}
    if(t-this.t<1/12)return
    this.t=t
    const cam=world.camera,axis=cam?.matrixWorld?.elements
    const x=aboard?cam.position.x:r?.x,d=aboard?-cam.position.z:r?.d
    if(!Number.isFinite(x)||!Number.isFinite(d))return
    const chair=world.lift?.chairs,crowd=chair?.crowd?.near
    if(!aboard&&crowd?.length&&crowd[0].k<=26){
      let nearest=null,best=Infinity
      for(let i=0;i<crowd.length;i++){
        const q=crowd[i]
        if(q.k>26)break
        // A tow rider has no cruise speed; a standing/injured skier is silent.
        if((q.pose!=='ski'&&q.pose!=='board')||!(q.speed>.025)||q.down||!q.look||q.lie)continue
        const dx=q.x-x,dd=q.d-d,R=dx*dx+dd*dd
        if(R>16*16)continue
        const tracks=this.tracks??=new WeakMap(),p=tracks.get(q.look)
        // The look array belongs to the actor (whereas the pose object is
        // reused by Crowd for different actors when the detail cap changes).
        if(!p){tracks.set(q.look,{t,x:q.x,d:q.d,dx,dd,fired:false});continue}
        const dt=t-p.t, fresh=dt>0&&dt<.65
        const vx=fresh?(q.x-p.x)/dt:0,vd=fresh?(q.d-p.d)/dt:0
        const rx=fresh?(dx-p.dx)/dt:0,rd=fresh?(dd-p.dd)/dt:0
        const rel2=rx*rx+rd*rd, speed=Math.hypot(vx,vd)
        const dot=dx*rx+dd*rd,ttc=rel2>1?-dot/rel2:-1
        if(!fresh||R>13*13)p.fired=false
        // Sound once on a converging pass, not from a group skiing beside
        // the listener at matching speed, and never from a wrap to run start.
        if(!p.fired&&t>=this.hold&&fresh&&speed>.8&&speed<50&&rel2>1.2&&rel2<75*75&&
           ttc>=-dt&&ttc<.65&&R<100&&R-dot*dot/rel2<6.6**2&&R<best){
          best=R;nearest={p,speed,pan:sideOf(dx,dd,axis),distance:Math.sqrt(R)}
        }
        p.t=t;p.x=q.x;p.d=q.d;p.dx=dx;p.dd=dd
      }
      if(nearest){nearest.p.fired=true;this.hold=t+.4;emit('ski',nearest.pan,1-nearest.distance/16,nearest.speed)}
    }else this.tracks=null
    if(!station||station.sq>24*24){this.doors=null;this.nearLift=null;return}
    const s=station.site,dist=Math.sqrt(station.sq),vol=(1-dist/25)**1.4
    const pan=sideOf(s.x-x,s.d-d,axis)
    if(this.nearLift!==s){this.nearLift=s;this.nextChat=t+1.65;this.doors=null}
    if(!world.c?.m?.dark&&dist<19&&t>=this.nextChat){emit('chat',pan,vol,0);this.nextChat=t+5.6+2.1*Math.cos(t*.77)}
    const cars=chair?.gondola
    if(!cars?.root?.visible)return
    const prev=this.doors??=new Map()
    const edge=(id,open,dx,dd)=>{
      const old=prev.get(id)
      prev.set(id,open)
      if(old==null)return
      if((open>.14&&old<=.14)||(open<.86&&old>=.86)){
        const v=1-Math.hypot(dx,dd)/18
        if(v>0)emit(open>old?'opening':'closing',sideOf(dx,dd,axis),v,0)
      }
    }
    for(let i=0;i<cars.n;i++){
      const dx=cars.middle[3*i]-x,dd=-cars.middle[3*i+2]-d
      const id=cars.which[i]
      if(dx*dx+dd*dd<18*18)edge(id,cars.openings[i],dx,dd)
      else prev.delete(id)
    }
    // The cabin you are in is hidden from the exterior instance batch.
    const own=world.roamGondola
    if(aboard&&own?.aboard&&Number.isFinite(world.gondola?.doors))edge(own.cabin,world.gondola.doors,0,0)
  }
}
// Original, wordless little sounds. Built lazily only on first audible use;
// no looping chatter or door machinery on a distant mountain.
export function mountainSample(kind,rate){
  const chat=kind==='chat',open=kind==='opening',duration=chat?1.7:open?.57:.67
  const data=new Float32Array(Math.ceil(rate*duration)),TAU=2*Math.PI
  if(chat){
    // A small group talking a little way off: three voices, each a voiced
    // pitch through two vowel resonances. No words. Worked out at a quarter
    // of the rate, which distance would take off anyway.
    const syll=[[.12,115,520,1100],[.31,128,700,1250],[.52,108,430,1900],[.7,205,560,1700],[.86,226,820,1300],[1.03,198,400,2100],[1.14,140,640,1150],[1.31,152,480,1500],[1.52,124,600,1050]]
    const n=Math.ceil(data.length/4)+1,x=new Float32Array(n)
    for(const [at,hz,f1,f2] of syll)for(let h=1;h*hz<2600;h++){
      const near=(f,w)=>Math.exp(-(((h*hz-f)/w)**2)),a=(near(f1,190)+.45*near(f2,260)+.05)/Math.sqrt(h)
      for(let i=Math.max(0,Math.floor((at-.12)*rate/4)),to=Math.min(n,(at+.12)*rate/4);i<to;i++){
        const t=i*4/rate-at
        x[i]+=.2*a*Math.cos(Math.PI*t/.24)**2*Math.sin(TAU*h*hz*(t-.35*t*t))
      }
    }
    for(let i=0;i<data.length;i++){const k=i>>2,u=i/4-k,t=i/rate;data[i]=(x[k]*(1-u)+x[k+1]*u)*Math.min(1,t/.025,(duration-t)/.045)}
    return data
  }
  let seed=731,low=0
  for(let i=0;i<data.length;i++){
    const t=i/rate, u=t/duration
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    const n=seed/2147483648-1;low+=.15*(n-low)
    const env=Math.min(1,t/.025,(duration-t)/.045)
    const slide=Math.sin(Math.PI*u)**1.6, hit=open?.07:duration-.075,z=t-hit
    const latch=z<0?0:Math.exp(-z*71)*Math.sin(TAU*(open?340:220)*z)
    data[i]=env*(slide*(.56*low+.08*Math.sin(TAU*(57*t+11*t*t)))+.46*latch)
  }
  return data
}
