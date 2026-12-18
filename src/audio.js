import {layers,ride,shots,clips,noise,rnd,hum,towers,span,machine,asleep} from './audio-mix.js'
import {rungs} from './governor.js'
// All audio is synthesized locally (audio-mix.js has the numbers). Three
// looping noise sources feed one band filter and gain per layer: snow under
// the skis, air, the mountain's wind, lift machinery and the snowcat. Events
// add short one-shots. Parameters change at most once a frame, always by a
// smooth glide, so nothing clicks; a limiter keeps stacked one-shots clean.
// Glide time of each layer in seconds: the snow layers fall silent within
// a few hundredths of leaving the ground.
const glide={hiss:.045,carve:.04,scrape:.04,ice:.04,hush:.06,slush:.05,squeak:.05,wind:.2,gale:.5,motor:.15}
// Each layer's filter passes a different share of its noise: these trims
// make a mix gain of g come out near 0.3 g RMS for the snow layers (measured
// in an offline render), and keep the air, wind and engine near their old level.
const trim={hiss:.85,carve:1.43,scrape:.98,ice:1.14,hush:.46,slush:1.85,squeak:1,wind:.3,gale:.2,motor:.1,lift:.5}
const gestures=['touchend','pointerup','click','keydown']
// Older Safari returns nothing from connect(), so nodes are joined one pair at a time.
const chain=(...n)=>{for(let i=1;i<n.length;i++)n[i-1].connect(n[i]);return n.at(-1)}
const quiet=p=>{p?.catch?.(()=>{})}
// A quarter second of silence as an 8 kHz, 8-bit WAV (128 is the 8-bit zero).
const hush=()=>{
  const n=2000,head=[82,73,70,70,...u32(36+n),87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,...u32(8000),...u32(8000),1,0,8,0,100,97,116,97,...u32(n)]
  return 'data:audio/wav;base64,'+btoa(String.fromCharCode(...head)+String.fromCharCode(128).repeat(n))
}
const u32=v=>[v&255,v>>8&255,v>>16&255,v>>24&255]
export class MountainSound{
  // `env` is the window, or a stand-in for tests.
  constructor(enabled,env=globalThis){
    Object.assign(this,{enabled,env,level:1,rand:rnd(91),next:0,last:{},mix:{},bed:false})
    const doc=env.document
    if(!doc?.addEventListener)return
    // Safari only lets audio start inside the handler of a finished touch or
    // click, and after a call or Siri the context is 'interrupted' until the
    // next one: every gesture wakes it if it sleeps.
    const wake=()=>this.wake()
    for(const g of gestures)doc.addEventListener(g,wake,{capture:true,passive:true})
    // Hidden tab: silent. Back (or restored from the back-forward cache): resume.
    // Only a gesture makes the context: the load's own pageshow does not.
    doc.addEventListener('visibilitychange',()=>doc.hidden?this.sleep():this.ctx&&this.wake())
    env.addEventListener?.('pageshow',()=>this.ctx&&this.wake())
  }
  wake(){
    if(!this.enabled||this.env.document?.hidden)return
    if(!this.ctx)return this.unlock()
    if(asleep(this.ctx))quiet(this.ctx.resume?.())
    this.hold(true)
    // Older iOS opens the output only once a sound has started in a gesture.
    if(!this.primed){
      this.primed=true
      try{const s=this.ctx.createBufferSource();s.buffer=this.ctx.createBuffer(1,1,this.ctx.sampleRate);s.connect(this.ctx.destination);s.start(0)}catch{}
    }
  }
  sleep(){this.hold(false);if(this.ctx&&this.ctx.state==='running')quiet(this.ctx.suspend?.())}
  // iOS 16 has no audioSession, and Web Audio there follows the silent switch.
  // A media element playing (silence, on a loop) moves the page to the
  // playback category, so the game is heard: started inside the gesture that
  // unlocks, paused whenever the sound is off or the page is hidden. Only
  // WebKit (GestureEvent): elsewhere a media element can duck the player's music.
  hold(on){
    const env=this.env,doc=env.document
    if(env.navigator?.audioSession||!env.GestureEvent||!doc?.createElement)return
    let a=this.keep
    if(on&&!a){
      try{
        a=this.keep=doc.createElement('audio')
        a.setAttribute('playsinline','');a.setAttribute('x-webkit-airplay','deny')
        a.loop=true;a.preload='auto';a.src=hush()
      }catch{this.keep=null;return}
    }
    if(!a)return
    if(on&&this.enabled&&!doc.hidden){if(a.paused!==false)quiet(a.play?.())}
    else if(a.paused===false)a.pause?.()
  }
  unlock(){
    if(!this.enabled)return
    if(this.ctx)return this.wake()
    const env=this.env,C=env.AudioContext||env.webkitAudioContext
    if(!C)return
    // Play through the iPhone's silent switch, as a game with sound turned on should.
    try{if(env.navigator?.audioSession)env.navigator.audioSession.type='playback'}catch{}
    this.hold(true)
    try{
      const ctx=this.ctx=new C(),rate=ctx.sampleRate
      const limit=ctx.createDynamicsCompressor()
      limit.threshold.value=-9;limit.knee.value=8;limit.ratio.value=6;limit.attack.value=.004;limit.release.value=.2
      limit.connect(ctx.destination)
      this.master=ctx.createGain()
      this.master.gain.value=.55*(this.volume??1)
      this.master.connect(limit)
      const buffer=data=>{const b=ctx.createBuffer(1,data.length,rate);b.getChannelData(0).set(data);return b}
      this.white=buffer(noise('white',rate*7|0,7))
      this.clips={}
      for(const [k,data] of Object.entries(clips(rate)))this.clips[k]=buffer(data)
      const loop=(buf,speed,at)=>{const s=ctx.createBufferSource();s.buffer=buf;s.loop=true;s.playbackRate.value=speed;s.start(0,at);return s}
      // Two reads of the same white noise, apart in time and a shade apart in
      // speed so no two layers repeat together, and pink for the low layers.
      const a=loop(this.white,1,0),b=loop(this.white,.987,3.3),p=loop(buffer(noise('pink',rate*5|0,11)),1,1.7)
      const L=this.layers={}
      const layer=(k,src,type,hz,q,grain)=>{
        const f=ctx.createBiquadFilter(),g=ctx.createGain()
        f.type=type;f.frequency.value=hz;f.Q.value=q;g.gain.value=0
        src.connect(f)
        // A grain stage between filter and level lets slow noise roughen it.
        if(grain){const m=ctx.createGain();m.gain.value=.6;chain(f,m,g);L[k]={f,g,m,src,on:true}}
        else {f.connect(g);L[k]={f,g,src,on:true}}
        g.connect(this.master)
      }
      layer('hiss',a,'bandpass',1300,.7)
      layer('carve',b,'bandpass',900,1.3)
      layer('scrape',a,'bandpass',1200,.6)
      layer('ice',b,'bandpass',3000,1.4,true)
      layer('hush',p,'lowpass',400,.5)
      layer('slush',a,'bandpass',600,.9,true)
      layer('squeak',b,'bandpass',2050,7)
      layer('wind',p,'bandpass',180,.6)
      layer('gale',p,'bandpass',240,.9)
      layer('motor',p,'bandpass',74,2.4)
      // Lift machinery: low rumble plus a drive's hum.
      layer('lift',p,'lowpass',115,3)
      const drive=ctx.createOscillator(),dg=ctx.createGain()
      drive.type='sawtooth';drive.frequency.value=47;dg.gain.value=.25
      chain(drive,dg,L.lift.f);drive.start(0)
      // Slowly varying noise roughens ice into chatter and slush into slaps.
      const rough=(k,hz,depth)=>{const f=ctx.createBiquadFilter(),g=ctx.createGain();f.type='lowpass';f.frequency.value=hz;f.Q.value=.7;g.gain.value=depth;chain(f,g,L[k].m.gain);L[k].mod={f,g,on:false}}
      rough('ice',30,22)
      rough('slush',8,40)
      this.mod=b
      this.setDetail(this.level)
      if(!env.document?.hidden)quiet(ctx.resume?.())
      this.wake()
    }catch(e){this.ctx=null;this.master=null}
  }
  set(enabled){
    this.enabled=enabled
    if(enabled)this.unlock()
    else this.hold(false)
    if(!this.master)return
    this.master.gain.setTargetAtTime(enabled?.55*(this.volume??1):0,this.ctx.currentTime,.04)
    // Off: once faded, the context stops using the battery.
    if(!enabled)setTimeout(()=>{if(!this.enabled)this.sleep()},250)
  }
  // 0 lite, 1 standard, 2 full (governor.js). Lite drops the dearest parts:
  // the chatter and slap modulation, the cold squeak and the powder thumps.
  setDetail(level){
    this.level=level
    const L=this.layers
    if(!L)return
    const full=level>0,link=(o,src,to)=>{if(full&&!o.on)src.connect(to);if(!full&&o.on)src.disconnect(to);o.on=full}
    for(const k of ['ice','slush']){link(L[k].mod,this.mod,L[k].mod.f);L[k].m.gain.value=full?.6:1}
    link(L.squeak,L.squeak.src,L.squeak.f)
  }
  // Glide one parameter, skipping changes too small to hear.
  aim(key,param,value,tau){
    if(Math.abs((this.last[key]??-1)-value)<1e-4)return
    this.last[key]=value
    param.setTargetAtTime(value,this.ctx.currentTime,tau)
  }
  update(r,action){
    // Muted, the end of a run still silences the layers, so unmuting on the menu brings no ride back.
    if(!this.master||!this.enabled&&action)return
    this.r=action?r:null
    const m=ride(r,{action,wind:this.wind,temp:this.temp??0},this.mix),L=this.layers
    for(const k of layers){
      if(k==='gale'&&this.bed)continue
      this.aim(k,L[k].g.gain,m[k][0]*trim[k],glide[k])
      this.aim(k+'Hz',L[k].f.frequency,m[k][1],.12)
    }
    if(this.level>0){
      this.aim('chatter',L.ice.mod.f.frequency,m.chatter,.2)
      this.aim('slap',L.slush.mod.f.frequency,m.slap,.2)
    }
    const t=this.ctx.currentTime
    // Deep snow thumps now and then under the skis, sooner the faster.
    if(this.level>0&&m.deep>.12&&t>=this.next){
      const k=this.rand()
      this.thump(50+22*k,32,.04+.12*m.deep,.16,0)
      this.next=t+(.22+.5*this.rand())/(.5+m.v)
    }
    // A grab: the jacket rustles as the hand goes down.
    if(r&&action&&!r.contact&&r.grab>.5&&!this.grabbed){this.grabbed=true;this.fire(shots('grab'))}
    if(!r||r.contact)this.grabbed=false
  }
  // Once a frame from main.js, whatever the screen: lifts, the hum of a
  // station near the piste, and a soft bed of wind and a distant lift under
  // story scenes. Reads only what the world already has.
  scene(world,screen){
    if(!this.master||!this.enabled||!world)return
    const lvl=rungs[world.rung]?.detail
    if(lvl!=null&&lvl!==this.level)this.setDetail(lvl)
    const L=this.layers,cut=!!world.cut
    let [g,f]=[0,110],gale=null,kind=null
    if(cut){[g,f]=machine.cut;gale=ride(null,{cut:true}).gale}
    else if(screen==='lift'&&world.mode==='lift'){
      const boarding=world.boarding&&!world.boarding.over
      kind=boarding?null:world.liftRide;[g,f]=machine[kind||'station']
      const air=world.fx?.air,gust=air?Math.min(1,air.gust||0):0
      gale=[.03+.06*gust,200+80*gust]
      if(kind){
        const d=kind==='drag'?-world.rider.root.position.z:-world.camera.position.z
        if(this.spanKind!==kind||this.spanLift!==world.lift){this.spanKind=kind;this.spanLift=world.lift;this.list=towers(kind,world.lift);this.span=null}
        const k=span(this.list,d)
        if(this.span!=null&&k!==this.span)this.clip('clack',kind==='chair'?.14:kind==='gondola'?.08:.05,kind==='gondola'?.8:1,0)
        this.span=k
      }
    }
    else if(screen==='ride'&&this.r){
      if(this.humLift!==world.lift){
        this.humLift=world.lift
        const ch=world.lift?.chairs,n=ch?.track?.nodes,dl=ch?.drag?.line
        this.stations=[...(n?.length?[n[0],n.at(-1)].map(p=>[p.x,-p.z]):[]),...(dl?[dl.d0,dl.d1].map(d=>[dl.at(d)+(ch.drag.sheave??.9),d]):[])]
      }
      let near=1e9
      for(const [x,d] of this.stations)near=Math.min(near,Math.hypot(x-this.r.x,d-this.r.d))
      g=hum(near);f=105
    }
    if(screen!=='lift')this.spanKind=null
    this.aim('lift',L.lift.g.gain,g*trim.lift,.3)
    this.aim('liftHz',L.lift.f.frequency,f,.3)
    // Scenes and lifts own the wind while they last; the ride takes it back.
    if(gale){this.bed=true;this.aim('gale',L.gale.g.gain,gale[0]*trim.gale,.6);this.aim('galeHz',L.gale.f.frequency,gale[1],.6)}
    else if(this.bed){this.bed=false;this.aim('gale',L.gale.g.gain,0,.6)}
  }
  // The start: a beep on each count, and a higher one with the wand on GO.
  cue(sign){if(this.master&&this.enabled)this.fire(shots('cue',sign))}
  event(name,v){
    if(!this.master||!this.enabled)return
    if(name==='grab'){if(this.grabbed)return;this.grabbed=true}
    this.fire(shots(name,v,this.r))
  }
  fire(list){for(const [k,...a] of list)this[k](...a)}
  tone(f,d=.16,vol=.09,delay=0){
    if(!this.master||!this.enabled)return
    const ctx=this.ctx,t=ctx.currentTime+delay,b=ctx.createOscillator(),g=ctx.createGain()
    b.type='sine';b.frequency.value=f
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(vol,t+.012)
    g.gain.exponentialRampToValueAtTime(.0003,t+d)
    chain(b,g,this.master)
    b.start(t);b.stop(t+d+.05)
  }
  // A body meeting snow: a low note falling in pitch.
  thump(f0,f1,vol,d,delay=0){
    const ctx=this.ctx,t=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain()
    o.type='sine';o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+d)
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.008);g.gain.exponentialRampToValueAtTime(.0003,t+d)
    chain(o,g,this.master)
    o.start(t);o.stop(t+d+.05)
  }
  // Spray and scrapes: a stretch of the noise, filtered and shaped.
  burst(type,hz,q,vol,d,delay=0){
    const ctx=this.ctx,t=ctx.currentTime+delay,s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain()
    s.buffer=this.white;f.type=type;f.frequency.value=hz;f.Q.value=q
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.006);g.gain.exponentialRampToValueAtTime(.0003,t+d)
    chain(s,f,g,this.master)
    s.start(t,this.rand()*6);s.stop(t+d+.05)
  }
  clip(name,vol,rate=1,delay=0){
    const ctx=this.ctx,t=ctx.currentTime+delay,s=ctx.createBufferSource(),g=ctx.createGain()
    s.buffer=this.clips[name];s.playbackRate.value=rate;g.gain.value=vol
    chain(s,g,this.master)
    s.start(t)
  }
}
