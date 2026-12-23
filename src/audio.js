import {layers,ride,needles,shots,clips,noise,rnd,hum,towers,span,rollers,machine,aperture,asleep} from './audio-mix.js'
import {NearMountain,mountainSample} from './mountain-nearby.js'
import {rungs} from './governor.js'
// All audio is synthesized locally (audio-mix.js has the numbers). Three
// looping noise sources feed one band filter and gain per layer: snow under
// the skis, air, the mountain's wind, lift machinery and the snowcat. Events
// add short one-shots. Parameters change at most once a frame, always by a
// smooth glide, so nothing clicks; a limiter keeps stacked one-shots clean.
// Glide time of each layer in seconds: the snow layers fall silent within
// a few hundredths of leaving the ground.
const glide={hiss:.045,carve:.04,scrape:.04,ice:.04,hush:.06,slush:.05,squeak:.05,body:.06,wind:.2,trees:.6,gale:.5,motor:.15}
// Each layer's filter passes a different share of its noise: these trims
// make a mix gain of g come out near 0.3 g RMS for the snow layers (measured
// in an offline render), and keep the air, wind and engine near their old level.
const trim={hiss:.85,carve:1.43,scrape:.98,ice:1.14,hush:.46,slush:1.85,squeak:1,body:1,wind:1.6,trees:.5,gale:.2,motor:.1,lift:.5}
const gestures=['touchend','pointerup','click','keydown']
// Older Safari returns nothing from connect(), so nodes are joined one pair at a time.
const chain=(...n)=>{for(let i=1;i<n.length;i++)n[i-1].connect(n[i]);return n.at(-1)}
const quiet=p=>{p?.catch?.(()=>{})}
// A quarter second of silence as an 8 kHz, 8-bit WAV (128 is the 8-bit zero).
const hush=()=>{
  const n=2000,head=[82,73,70,70,...u32(36+n),87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,...u32(8000),...u32(8000),1,0,8,0,100,97,116,97,...u32(n)]
  return 'data:audio/wav;base64,'+btoa(String.fromCharCode(...head)+String.fromCharCode(128).repeat(n))
}
// A spoken story line is found by its speaker and words, so a line that is rewritten falls silent rather than saying the old words.
export const voiceId=(who,text)=>[...who+'|'+text].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261).toString(36)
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
      // Everything but a spoken line goes through here, to step back under it.
      this.fx=ctx.createGain()
      this.fx.connect(this.master)
      // Only outside people and passing skiers use this window. Door
      // mechanisms originate at the cabin and still click when it seals.
      this.windowFilter=ctx.createBiquadFilter()
      this.windowFilter.type='lowpass';this.windowFilter.Q.value=.7
      this.windowFilter.frequency.value=Math.min(rate*.45,14500)
      this.street=ctx.createGain();chain(this.windowFilter,this.street,this.fx)
      const buffer=data=>{const b=ctx.createBuffer(1,data.length,rate);b.getChannelData(0).set(data);return b}
      this.white=buffer(noise('white',rate*7|0,7))
      this.grit=buffer(noise('grit',rate*5|0,23))
      this.clips={}
      for(const [k,data] of Object.entries(clips(rate)))this.clips[k]=buffer(data)
      const loop=(buf,speed,at)=>{const s=ctx.createBufferSource();s.buffer=buf;s.loop=true;s.playbackRate.value=speed;s.start(0,at);return s}
      // Two reads of the same white noise, apart in time and a shade apart in
      // speed so no two layers repeat together, and pink for the low layers.
      const a=loop(this.white,1,0),b=loop(this.white,.987,3.3),p=loop(buffer(noise('pink',rate*5|0,11)),1,1.7)
      // Snow under the skis, which is run over faster the faster you go.
      const snow=this.snow=loop(this.grit,1,0)
      const L=this.layers={}
      const layer=(k,src,type,hz,q,grain)=>{
        const f=ctx.createBiquadFilter(),g=ctx.createGain()
        f.type=type;f.frequency.value=hz;f.Q.value=q;g.gain.value=0
        src.connect(f)
        // A grain stage between filter and level lets slow noise roughen it.
        if(grain){const m=ctx.createGain();m.gain.value=.6;chain(f,m,g);L[k]={f,g,m,src,on:true}}
        else {f.connect(g);L[k]={f,g,src,on:true}}
        g.connect(this.fx)
      }
      layer('hiss',snow,'bandpass',1300,.7)
      layer('carve',snow,'bandpass',900,1.3)
      // A weighted outside ski is just off-centre under the boot. Keep
      // the broad underneath rush centred; only the loaded edge moves.
      this.edgePan=ctx.createStereoPanner?.()
      if(this.edgePan){L.carve.g.disconnect(this.fx);chain(L.carve.g,this.edgePan,this.fx)}
      layer('scrape',snow,'bandpass',1200,.6)
      layer('ice',snow,'bandpass',3000,1.4,true)
      layer('hush',p,'lowpass',400,.5)
      layer('slush',a,'bandpass',600,.9,true)
      layer('squeak',b,'bandpass',2050,7)
      layer('body',p,'bandpass',110,1,true)
      layer('wind',p,'bandpass',180,.6,true)
      layer('gale',p,'bandpass',240,.9)
      layer('trees',p,'bandpass',700,.5)
      layer('motor',p,'bandpass',74,2.4)
      // Lift machinery: low rumble plus a drive's hum.
      layer('lift',p,'lowpass',115,3)
      const drive=this.drive=ctx.createOscillator(),dg=ctx.createGain()
      drive.type='sawtooth';drive.frequency.value=47;dg.gain.value=.25
      chain(drive,dg,L.lift.f);drive.start(0)
      // Slowly varying noise roughens ice into chatter and slush into slaps.
      const rough=(k,hz,depth)=>{const f=ctx.createBiquadFilter(),g=ctx.createGain();f.type='lowpass';f.frequency.value=hz;f.Q.value=.7;g.gain.value=depth;chain(f,g,L[k].m.gain);L[k].mod={f,g,on:false}}
      rough('ice',30,14)
      // The same chatter shakes the ski, and gusts buffet the helmet.
      L.ice.mod.g.connect(L.body.m.gain)
      rough('wind',4,18)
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
    for(const k of ['ice','slush','wind']){link(L[k].mod,this.mod,L[k].mod.f);L[k].m.gain.value=full?.6:1}
    link(L.squeak,L.squeak.src,L.squeak.f)
  }
  // Glide one parameter, skipping changes too small to hear.
  aim(key,param,value,tau){
    if(Math.abs((this.last[key]??-1)-value)<1e-4)return
    this.last[key]=value
    param.setTargetAtTime(value,this.ctx.currentTime,tau)
  }
  // `stair` counts the steps on a station's stairs, for a rider on foot there.
  update(r,action,stair){
    // Muted, the end of a run still silences the layers, so unmuting on the menu brings no ride back.
    if(!this.master||!this.enabled&&action)return
    this.r=action?r:null
    const onSkis=action&&stair==null
    const m=ride(r,{action:onSkis,wind:this.wind,wood:this.wood,temp:this.temp??0},this.mix),L=this.layers
    for(const k of layers){
      if((k==='gale'||k==='trees')&&this.bed)continue
      this.aim(k,L[k].g.gain,m[k][0]*trim[k],glide[k])
      this.aim(k+'Hz',L[k].f.frequency,m[k][1],.12)
    }
    if(this.edgePan)this.aim('edgePan',this.edgePan.pan,
      onSkis&&r?.contact&&!r.down?Math.max(-1,Math.min(1,Number(r.edge)||0))*(r.board?.10:.36):0,.09)
    this.aim('snow',this.snow.playbackRate,.55+.9*m.v,.1)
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
    // Turning over in a tumble, or on foot: a sound for each half turn or step.
    const c=action&&r?.crash,name=stair!=null?'stair':c?.phase==='walk'?'step':c?.phase==='roll'?'roll':null
    const n=!name?null:stair??Math.floor((name==='roll'?c.roll:c.stride)/Math.PI)
    if(n!=null&&this.foot!=null&&n!==this.foot)this.fire(shots(name,n,r))
    this.foot=n
    // A grab: the jacket rustles as the hand goes down.
    if(r&&action&&!r.contact&&r.grab>.5&&!this.grabbed){this.grabbed=true;this.fire(shots('grab'))}
    if(!r||r.contact)this.grabbed=false
  }
  // Once a frame from main.js, whatever the screen: lifts, the hum of a
  // station near the piste, and a soft bed of wind and a distant lift under
  // story scenes. Reads only what the world already has.
  scene(world,screen,free=false,player=null){
    if(!free||!this.enabled||this.volume===0||this.env.document?.hidden)this.quietMountain()
    if(!this.master||!this.enabled||!world)return
    const lvl=rungs[world.rung]?.detail
    if(lvl!=null&&lvl!==this.level)this.setDetail(lvl)
    const L=this.layers,cut=!!world.cut,at=world.camera?.position?.z
    // Main stops updating the ski rider on entering a cabin. Release the
    // last foot, snow and helmet-wind frame, rather than freezing its gain.
    if(screen!=='ride'&&this.r)this.update(null,false)
    this.wood=world.c?.exposure&&Number.isFinite(at)?1-world.c.exposure(-at):0
    let [g,f]=[0,110],gale=null,trees=[0,700],kind=null,opening=1
    if(cut){[g,f]=machine.cut;gale=ride(null,{cut:true}).gale}
    else if(screen==='lift'&&world.mode==='lift'){
      const boarding=world.boarding&&!world.boarding.over
      kind=boarding?null:world.liftRide;[g,f]=machine[kind||'station']
      const air=world.fx?.air,gust=air?Math.min(1,air.gust||0):0
      opening=aperture(kind==='gondola',world.gondola?.doors)
      gale=[(.03+.06*gust)*(.065+.935*opening),110+opening*(90+80*gust)]
      trees=needles(air,kind==='gondola'?.2*this.wood:this.wood)
      trees[0]*=.04+.96*opening
      trees[1]*=.48+.52*opening
      if(kind){
        const d=kind==='drag'?-world.rider.root.position.z:-world.camera.position.z
        if(this.spanKind!==kind||this.spanLift!==world.lift){this.spanKind=kind;this.spanLift=world.lift;this.list=towers(kind,world.lift);this.span=null}
        const k=span(this.list,d)
        if(this.span!=null&&k!==this.span)this.clip('clack',kind==='chair'?.14:kind==='gondola'?.033+.047*opening:.05,kind==='gondola'?.68+.12*opening:1,0)
        this.span=k
        const by=rollers(this.list,d)
        // Each chair wheel set passes the tower. The padded cabin keeps
        // the low cable vibration without the exposed chair's bright buzz.
        g=(g+.052*by)*(.30+.70*opening)
        f=(f+350*by)*(.56+.44*opening)
      }
    }
    else if(screen==='ride'&&this.r){
      if(this.humLift!==world.lift){
        this.humLift=world.lift
        const ch=world.lift?.chairs,n=ch?.track?.nodes,dl=ch?.drag?.line
        this.stations=[...(n?.length?[n[0],n.at(-1)].map(p=>[p.x,-p.z]):[]),...(dl?[dl.d0,dl.d1].map(d=>[dl.at(d)+(ch.drag.sheave??.9),d]):[])]
      }
      let near=1e9
      for(const [x,d] of this.stations||[])near=Math.min(near,Math.hypot(x-this.r.x,d-this.r.d))
      g=hum(near);f=105+5000*g
    }
    this.aim('outside',this.street.gain,.12+.88*opening,.08)
    this.aim('outsideHz',this.windowFilter.frequency,620+opening*(Math.min(this.ctx.sampleRate*.45,14500)-620),.09)
    if(free&&this.volume!==0&&!this.env.document?.hidden){
      const chairs=world.lift?.chairs
      if(chairs){
        const aboard=screen==='lift',r=player||this.r,pos=world.camera?.position
        const x=aboard?pos?.x:r?.x,d=aboard?-pos?.z:r?.d
        if(this.freeStationsFor!==chairs){
          this.freeStationsFor=chairs;this.freeStationTime=-Infinity
          const line=chairs.gondola?.line,ns=chairs.track?.nodes,drag=chairs.drag?.line
          this.freeStations=[
            ...(line?.stations||[]).map(s=>({...line.at(s.s+s.dir*3,4.5),gondola:true})),
            ...(ns?.length?[ns[0],ns.at(-1)].map(p=>({x:p.x,d:-p.z})):[]),
            ...(drag?[drag.d0,drag.d1].map(d=>({x:drag.at(d),d})):[]),
            // People stand about at the huts too.
            ...(world.c?.solids||[]).filter(o=>o.kind==='building')
          ]
        }
        const near=this.nearSite??={sq:Infinity,site:null}
        // Cache the handful of station distances between acoustic ticks.
        // No nodes or sources stay alive for out-of-earshot ambience.
        if(world.time<this.freeStationTime||world.time-this.freeStationTime>=1/12){
          this.freeStationTime=world.time;near.sq=Infinity;near.site=null
          for(const s of this.freeStations){const dx=s.x-x,dd=s.d-d,v=dx*dx+dd*dd;if(v<near.sq){near.sq=v;near.site=s}}
        }
        const {sq,site}=near
        // Reuse the existing drive bus: the gondola does not stack another hum.
        if(site?.gondola&&sq<80*80){g=Math.max(g,hum(Math.sqrt(sq))*(.30+.70*opening));f=Math.max(f,(105+5000*g)*(.56+.44*opening))}
        if(sq<576||(!aboard&&chairs.crowd?.near?.[0]?.k<=26)||this.mountain){
          const m=this.mountain??=new NearMountain()
          m.sample(world,r,aboard,site?near:null,this.nearEmit??=(...a)=>this.localSound(...a))
          if(sq>=576&&(aboard||!(chairs.crowd?.near?.[0]?.k<=26)))this.mountain=null
        }
      }
    }
    if(screen!=='lift')this.spanKind=null
    // The slow cable drive stays low; at a station the grip transfers
    // onto faster platform rollers. Never start another oscillator.
    if(g>0)this.aim('driveHz',this.drive.frequency,kind==='gondola'?39:kind==='chair'?48:kind==='drag'?57:cut?44:54,.21)
    this.aim('lift',L.lift.g.gain,g*trim.lift,.3)
    this.aim('liftHz',L.lift.f.frequency,f,.3)
    // Scenes and lifts own the wind while they last; the ride takes it back.
    if(gale){this.bed=true;this.aim('gale',L.gale.g.gain,gale[0]*trim.gale,.6);this.aim('galeHz',L.gale.f.frequency,gale[1],.6);this.aim('trees',L.trees.g.gain,trees[0]*trim.trees,.6);this.aim('treesHz',L.trees.f.frequency,trees[1],.6)}
    else if(this.bed){this.bed=false;this.aim('gale',L.gale.g.gain,0,.6);this.aim('trees',L.trees.g.gain,0,.6)}
  }
  quietMountain(){
    this.mountain=null
    if(this.nearVoices?.size){
      for(const voice of this.nearVoices){voice.g.disconnect();try{voice.s.stop()}catch{}}
      this.nearVoices.clear()
    }
  }
  localSound(kind,pan,weight,speed){
    if(!this.ctx||!this.enabled||this.volume===0||weight<=0||this.nearVoices?.size>=4)return
    const c=this.ctx,t=c.currentTime,s=c.createBufferSource(),g=c.createGain()
    const voices=this.nearVoices??=new Set(),voice={s,g}
    const cleanup=()=>{voices.delete(voice);s.disconnect();g.disconnect();f?.disconnect();p?.disconnect()}
    // On Safari versions without StereoPanner, use equal-power Panner;
    // only hosts without either API fall back to centred mono.
    const p=c.createStereoPanner?.()||c.createPanner?.()
    if(p?.pan)p.pan.value=pan
    else if(p){p.panningModel='equalpower';p.setPosition?.(pan,0,-Math.sqrt(Math.max(.01,1-pan*pan)))}
    chain(g,...(p?[p]:[]),kind==='ski'||kind==='chat'?this.windowFilter:this.fx)
    let f, duration,offset=0, peak
    if(kind==='ski'){
      const k=Math.min(1,Math.max(0,(speed-3)/14));s.buffer=this.white;offset=this.rand()*5
      f=c.createBiquadFilter();f.type='bandpass';f.Q.value=.65
      f.frequency.setValueAtTime(1700+1800*k,t)
      duration=.68-.38*k
      f.frequency.exponentialRampToValueAtTime(1450-550*k,t+duration)
      peak=(.095+.23*k)*weight;chain(s,f,g)
    }else{
      const bank=this.nearSamples??={}
      if(!bank[kind]){const a=mountainSample(kind,c.sampleRate),b=c.createBuffer(1,a.length,c.sampleRate);b.getChannelData(0).set(a);bank[kind]=b}
      s.buffer=bank[kind];s.playbackRate.value=kind==='chat'?.87+.25*this.rand():1
      duration=s.buffer.length/c.sampleRate/s.playbackRate.value
      const hut=kind==='chat'&&this.nearSite?.site?.kind==='building'
      peak=(kind==='chat'?(hut?.15:.17):.13)*weight
      // A conversation in the hut comes through timber and glass; a
      // queue beside the open platform is less muffled at the same distance.
      if(hut){f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=890;f.Q.value=.65;chain(s,f,g)}
      else s.connect(g)
    }
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(peak,t+(kind==='ski'?duration*.36:.014))
    if(kind!=='ski')g.gain.setValueAtTime(peak,t+duration*.89)
    g.gain.exponentialRampToValueAtTime(.00008,t+duration)
    s.onended=cleanup;voices.add(voice);s.start(t,offset);s.stop(t+duration+.015)
  }
  // The start: a beep on each count, and a higher one with the wand on GO.
  cue(sign){if(this.master&&this.enabled){if(sign)this.heard?.('cue');this.fire(shots('cue',sign))}}
  event(name,v){
    if(!this.master||!this.enabled)return
    if(name==='grab'){if(this.grabbed)return;this.grabbed=true}
    // The phone's music steps back for the sounds that matter (phone-music.js).
    this.heard?.(name,v)
    this.fire(shots(name,v,this.r))
  }
  releaseDialogue(){
    if(!this.fx)return
    const gain=this.fx.gain,at=this.ctx.currentTime
    // A user can skip a line while its first fade is still scheduled.
    gain.cancelAndHoldAtTime?.(at)
    gain.setTargetAtTime(1,at,.30)
  }
  // Speak a story line; the next line, or none, cuts it off. `speech` then has its length, and `over` once it is finished.
  async say(who,text,radio){
    this.speech?.src?.stop()
    this.releaseDialogue()
    const s=this.speech=who?{}:null
    if(!s||!this.master||!this.enabled||this.voices===false)return
    try{
      const name='voices/'+voiceId(who,text)+'.mp3',file=await fetch(this.env.ALPINE_ASSETS?.[name]||'./assets/'+name)
      if(!file.ok)return
      const ctx=this.ctx,buffer=await ctx.decodeAudioData(await file.arrayBuffer())
      if(this.speech!==s)return
      const src=ctx.createBufferSource(),g=ctx.createGain(),f=radio&&ctx.createBiquadFilter()
      src.buffer=buffer;g.gain.value=1.5*(this.voiceVolume??1)
      if(f){f.type='bandpass';f.frequency.value=1500;f.Q.value=.8}
      chain(...[src,f,g,this.master].filter(Boolean))
      src.onended=()=>{s.over=true;if(this.speech===s)this.releaseDialogue()}
      // Reserve the dialogue channel, including its first consonant. A
      // short fade before playback removes the FX without a hard click.
      const gain=this.fx.gain,now=ctx.currentTime,at=gain.cancelAndHoldAtTime&&gain.linearRampToValueAtTime?now+.016:now
      if(gain.cancelAndHoldAtTime&&gain.linearRampToValueAtTime){
        gain.cancelAndHoldAtTime(now);gain.linearRampToValueAtTime(.12,at)
      }else gain.setTargetAtTime(.12,now,.01)
      src.start(at)
      this.heard?.('voice',buffer.duration)
      Object.assign(s,{src,data:buffer.getChannelData(0),rate:buffer.sampleRate,start:at,length:buffer.duration})
    }catch(e){console.warn('Voice line could not be played',e)}
  }
  // How loud the spoken line is right now, 0 to 1: it opens the speaker's mouth.
  mouth(){
    const s=this.speech
    if(!s?.data||s.over)return 0
    const at=(this.ctx.currentTime-s.start)*s.rate|0,n=s.rate*.04|0
    let sum=0
    for(let i=at;i<at+n;i+=4)sum+=(s.data[i]||0)**2
    return Math.min(1,Math.sqrt(sum*4/n)*5)
  }
  fire(list){for(const [k,...a] of list)this[k](...a)}
  tone(f,d=.16,vol=.09,delay=0){
    if(!this.master||!this.enabled)return
    const ctx=this.ctx,t=ctx.currentTime+delay,b=ctx.createOscillator(),g=ctx.createGain()
    b.type='sine';b.frequency.value=f
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(vol,t+.012)
    g.gain.exponentialRampToValueAtTime(.0003,t+d)
    chain(b,g,this.fx)
    b.start(t);b.stop(t+d+.05)
  }
  // A body meeting snow: a low note falling in pitch.
  thump(f0,f1,vol,d,delay=0){
    const ctx=this.ctx,t=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain()
    o.type='sine';o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+d)
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.008);g.gain.exponentialRampToValueAtTime(.0003,t+d)
    chain(o,g,this.fx)
    o.start(t);o.stop(t+d+.05)
  }
  // Spray and scrapes: a stretch of the noise, filtered and shaped.
  burst(type,hz,q,vol,d,delay=0){
    const ctx=this.ctx,t=ctx.currentTime+delay,s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain()
    s.buffer=this.grit;f.type=type;f.frequency.value=hz;f.Q.value=q
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.006);g.gain.exponentialRampToValueAtTime(.0003,t+d)
    chain(s,f,g,this.fx)
    s.start(t,this.rand()*4);s.stop(t+d+.05)
  }
  clip(name,vol,rate=1,delay=0){
    const ctx=this.ctx,t=ctx.currentTime+delay,s=ctx.createBufferSource(),g=ctx.createGain()
    s.buffer=this.clips[name];s.playbackRate.value=rate;g.gain.value=vol
    chain(s,g,this.fx)
    s.start(t)
  }
}
