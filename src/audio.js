import {clamp} from './trails.js'
// All audio is synthesized locally. The air and edge layers respond to the
// current downhill velocity, skid angle, snow contact and braking pressure.
export class MountainSound {
  constructor(enabled){this.enabled=enabled}
  unlock(){
    if(!this.enabled)return
    if(this.ctx){if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});return}
    const C=window.AudioContext||window.webkitAudioContext
    if(!C)return
    try {
      const ctx=this.ctx=new C()
      this.master=ctx.createGain()
      this.master.gain.value=.55
      this.master.connect(ctx.destination)
      const length=ctx.sampleRate*4
      const buffer=ctx.createBuffer(1,length,ctx.sampleRate),out=buffer.getChannelData(0)
      for(let i=0;i<length;i++)out[i]=Math.random()*2-1
      const layer=(freq,q,offset)=>{
        const src=ctx.createBufferSource(),tone=ctx.createBiquadFilter(),gain=ctx.createGain()
        src.buffer=buffer;src.loop=true
        tone.type='bandpass';tone.frequency.value=freq;tone.Q.value=q
        gain.gain.value=0
        src.connect(tone).connect(gain).connect(this.master)
        src.start(0,offset)
        return {gain:gain.gain,hz:tone.frequency}
      }
      this.air=layer(180,.66,0)
      this.edge=layer(1280,.46,.92)
      this.snow=layer(390,.52,2.36)
      ctx.resume().catch(()=>{})
    } catch {this.ctx=null}
  }
  set(enabled){
    this.enabled=enabled
    if(enabled)this.unlock()
    if(this.master)this.master.gain.setTargetAtTime(enabled?.55:0,this.ctx.currentTime,.04)
  }
  update(r,action){
    if(!this.master||!this.enabled)return
    const now=this.ctx.currentTime,v=action?clamp(r.speed/30):0
    const air=.012+.31*v*v
    const carve=action&&r.contact?r.carve:0
    this.air.gain.setTargetAtTime(air,now,.2)
    this.air.hz.setTargetAtTime(160+v*346,now,.3)
    this.edge.gain.setTargetAtTime(action&&r.contact?v*(.01+carve*.099+r.off*.06):0,now,.05)
    this.edge.hz.setTargetAtTime(890+v*1200+carve*580,now,.11)
    this.snow.gain.setTargetAtTime(action&&r.contact?v*(.079+.17*carve+.21*r.rough):0,now,.086)
  }
  tone(f,d=.16,vol=.09,delay=0){
    if(!this.master||!this.enabled)return
    const ctx=this.ctx,t=ctx.currentTime+delay,b=ctx.createOscillator(),g=ctx.createGain()
    b.type='sine';b.frequency.value=f
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(vol,t+.012)
    g.gain.exponentialRampToValueAtTime(.0003,t+d)
    b.connect(g).connect(this.master)
    b.start(t);b.stop(t+d+.05)
  }
  event(name,v){
    if(!this.master||!this.enabled)return
    if(name==='pass'){this.tone(720,.24);this.tone(1080,.34,.063,.074)}
    if(name==='miss')this.tone(225,.2,.09)
    if(name==='finish')[493,624,739,989].forEach((f,i)=>this.tone(f,.72,.092,i*.124))
    if(name==='land'||name==='bank'){
      this.tone(72,.19,.22)
      const g=this.snow.gain,t=this.ctx.currentTime
      g.cancelScheduledValues(t);g.setValueAtTime(.4+Math.min(.32,v||0),t);g.setTargetAtTime(.04,t+.046,.13)
    }
  }
}
