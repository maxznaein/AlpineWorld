import {rnd} from './audio-mix.js'
// The phone's music. Every track is original and is played live from the
// numbers below: nothing is downloaded and nothing is recorded. A track is a
// form of eight-bar sections, each with its own chords and its own set of
// players, so three minutes of it never sit on one loop; the last bar runs
// straight on into the first. `bar()` is plain data and is tested in node;
// `Music` turns it into Web Audio on the game's own context, under its
// master level, limiter and mute (audio.js).
const scales={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],dorian:[0,2,3,5,7,9,10],lydian:[0,2,4,6,7,9,11]}
// The five notes of a scale a tune can land on over any of its chords.
const five={major:[0,1,2,4,5],lydian:[0,1,2,4,5],minor:[0,2,3,4,6],dorian:[0,2,3,4,6]}
// Players, by letter: p pad, b bass, k kick, s snare, h hat, a arpeggio, l lead.
// Chords are scale degrees, one a bar. Patterns have sixteen steps a bar:
// drums 'x', bass and arpeggio a digit (bass: degrees above the chord's root;
// arpeggio: which note of the chord, 3 the octave).
export const tracks=Object.freeze([
  {id:'first-chair',name:'First Chair',mood:'Bright',bpm:112,root:50,scale:'major',form:'IAABABCABBAO',pad:'sawtooth',lead:'triangle',
    kick:'x...x...x...x...',snare:'....x.......x...',hat:'..x...x...x...x.',bass:'0..0..4.0..0..7.',arp:'0.1.2.1.3.2.1.2.',
    parts:{I:{chords:[0,0,3,3,0,0,4,4],on:'pa'},A:{chords:[0,4,5,3],on:'pbksha'},B:{chords:[0,4,5,3],on:'pbkshal'},C:{chords:[3,4,5,5,3,4,0,0],on:'pbhl'},O:{chords:[0,3,0,3,0,3,0,0],on:'pa'}}},
  {id:'corduroy',name:'Corduroy',mood:'Easy',bpm:82,root:45,scale:'minor',sevenths:true,swing:.16,form:'IABABCABO',pad:'triangle',lead:'sine',
    kick:'x.....x...x.....',snare:'....x.......x...',hat:'x.x.x.x.x.x.x.x.',bass:'0.....0...4.....',arp:'..2...1...3...1.',
    parts:{I:{chords:[0,5,3,4],on:'ph'},A:{chords:[0,5,3,4],on:'pbksha'},B:{chords:[0,5,3,4],on:'pbkshl'},C:{chords:[5,6,0,0],on:'pbal'},O:{chords:[0,5,3,0],on:'pa'}}},
  {id:'powder-day',name:'Powder Day',mood:'Fast',bpm:126,root:43,scale:'minor',form:'IAABAABCABBAO',pad:'sawtooth',lead:'square',saw:true,
    kick:'x...x...x...x...',snare:'....x.......x...',hat:'x.x.x.x.x.xxx.x.',bass:'0.0.0.070.0.0.07',arp:'0213021302130213',
    parts:{I:{chords:[0,0,5,6],on:'pah'},A:{chords:[0,0,5,6],on:'pbksha'},B:{chords:[0,0,5,6],on:'pbkshal'},C:{chords:[3,5,6,0],on:'pbkl'},O:{chords:[0,0,5,6,0,0,0,0],on:'pbh'}}},
  {id:'blue-hour',name:'Blue Hour',mood:'Calm',bpm:66,root:48,scale:'lydian',sevenths:true,form:'IABACBO',pad:'triangle',lead:'sine',
    kick:'................',snare:'................',hat:'................',bass:'0...............',arp:'0.....2.....3...',
    parts:{I:{chords:[0,4,1,0],on:'p'},A:{chords:[0,4,1,0,5,4,1,0],on:'pa'},B:{chords:[0,4,1,0,5,4,1,0],on:'pbal'},C:{chords:[5,4,5,1],on:'pbl'},O:{chords:[0,4,1,0],on:'pa'}}},
  {id:'apres',name:'Après',mood:'Warm',bpm:104,root:52,scale:'dorian',sevenths:true,swing:.08,form:'IAABAACABBO',pad:'triangle',lead:'triangle',
    kick:'x..x..x...x.x...',snare:'....x.......x..x',hat:'x.xxx.xxx.xxx.xx',bass:'0..0.7..0.4.0.7.',arp:'..0...1...2...1.',
    parts:{I:{chords:[0,0,3,3],on:'pkh'},A:{chords:[0,0,3,3],on:'pbksha'},B:{chords:[0,3,4,3],on:'pbkshl'},C:{chords:[2,2,6,6,0,0,3,3],on:'pbhal'},O:{chords:[0,0,3,0],on:'pbh'}}},
  {id:'night-ride',name:'Night Ride',mood:'Neon',bpm:118,root:45,scale:'minor',form:'IAABABCABBAO',pad:'sawtooth',lead:'square',saw:true,
    kick:'x...x...x...x...',snare:'....x.......x...',hat:'..x...x...x...x.',bass:'0.00.00.0.00.00.',arp:'0.1.2.3.2.1.0.2.',
    parts:{I:{chords:[0,0,5,5],on:'pb'},A:{chords:[0,5,2,6],on:'pbksha'},B:{chords:[0,5,2,6],on:'pbkshal'},C:{chords:[3,3,0,0,5,5,6,6],on:'pbal'},O:{chords:[0,5,2,6,0,0,0,0],on:'pa'}}},
  {id:'switchback',name:'Switchback',mood:'Funky',bpm:98,root:50,scale:'dorian',sevenths:true,swing:.1,form:'IABAABCABBO',pad:'triangle',lead:'square',
    kick:'x..x....x.x.....',snare:'....x..x....x...',hat:'x.xxx.xxx.xxx.xx',bass:'0..70.0...4.7.0.',arp:'....2..1....3..2',
    parts:{I:{chords:[0,0,3,3],on:'bh'},A:{chords:[0,0,3,3],on:'pbksha'},B:{chords:[0,3,6,3],on:'pbkshl'},C:{chords:[4,4,3,3,2,2,3,3],on:'pbkha'},O:{chords:[0,3,0,0],on:'pbh'}}},
  {id:'black-run',name:'Black Run',mood:'Heavy',bpm:140,root:40,scale:'minor',form:'IAABAABCCABBAO',pad:'sawtooth',lead:'sawtooth',saw:true,
    kick:'x..x..x.x..x..x.',snare:'....x.......x...',hat:'x.x.x.x.x.x.x.x.',bass:'0000000000004444',arp:'0...2...3...2...',
    parts:{I:{chords:[0,0,0,0],on:'bh'},A:{chords:[0,0,6,5],on:'pbksh'},B:{chords:[0,0,6,5],on:'pbkshl'},C:{chords:[5,6,0,0,5,6,4,4],on:'pbksa'},O:{chords:[0,0,6,5,0,0,0,0],on:'pbk'}}},
  {id:'snow-globe',name:'Snow Globe',mood:'Dreamy',bpm:76,root:53,scale:'major',sevenths:true,form:'IABACBAO',pad:'triangle',lead:'triangle',
    kick:'x.........x.....',snare:'........x.......',hat:'....x.......x...',bass:'0.......4.......',arp:'0.2.3.2.1.2.3.2.',
    parts:{I:{chords:[0,3,0,3],on:'a'},A:{chords:[0,3,5,3],on:'pba'},B:{chords:[0,3,5,3],on:'pbkshal'},C:{chords:[1,4,0,5,1,4,0,0],on:'pbl'},O:{chords:[0,3,0,0],on:'pa'}}},
  {id:'last-lift',name:'Last Lift',mood:'Golden',bpm:92,root:48,scale:'major',sevenths:true,swing:.06,form:'IABABCABBO',pad:'triangle',lead:'sine',
    kick:'x.....x.x.......',snare:'....x.......x...',hat:'x.x.x.x.x.x.x.x.',bass:'0.....0.4...2...',arp:'0..1..2..3..2.1.',
    parts:{I:{chords:[0,4,5,3],on:'pa'},A:{chords:[0,4,5,3],on:'pbksha'},B:{chords:[3,4,0,5,3,4,0,0],on:'pbkshl'},C:{chords:[5,3,0,4],on:'pbal'},O:{chords:[3,4,0,0],on:'pa'}}},
  {id:'halfpipe',name:'Halfpipe',mood:'Bouncy',bpm:132,root:47,scale:'major',form:'IAABABCAABBAO',pad:'sawtooth',lead:'square',
    kick:'x...x...x...x.x.',snare:'....x.......x..x',hat:'..x...x...x...x.',bass:'0.7.0.7.0.7.4.7.',arp:'0.2.3.2.0.2.3.2.',
    parts:{I:{chords:[0,0,3,4],on:'bka'},A:{chords:[0,5,3,4],on:'pbksha'},B:{chords:[0,5,3,4],on:'pbkshal'},C:{chords:[1,1,5,5,3,3,4,4],on:'pbhl'},O:{chords:[0,5,3,4,0,0,0,0],on:'bka'}}},
  {id:'whiteout',name:'Whiteout',mood:'Epic',bpm:108,root:43,scale:'minor',form:'IIABABCCABBO',pad:'sawtooth',lead:'triangle',
    kick:'x.....x.x.....x.',snare:'........x.......',hat:'x...x...x...x...',bass:'0...0...0...0...',arp:'0120120120120123',
    parts:{I:{chords:[0,5,2,6],on:'p'},A:{chords:[0,5,2,6],on:'pbka'},B:{chords:[0,5,2,6],on:'pbkshal'},C:{chords:[5,6,0,2,5,6,4,4],on:'pbksl'},O:{chords:[0,5,0,0],on:'pa'}}}
])
export const bars=t=>t.form.length*8
export const barSeconds=t=>240/t.bpm
export const seconds=t=>t.file?t.lasts||0:bars(t)*barSeconds(t)
// A scale degree as a MIDI note: degrees past the seventh climb an octave.
export const pitch=(t,d)=>t.root+scales[t.scale][((d%7)+7)%7]+12*Math.floor(d/7)
// One bar as notes: [player, MIDI note, step, steps long, level]. The same
// bar is the same notes every time, so a section that comes back is the tune
// the ear remembers, and the whole track repeats exactly.
export function bar(t,n){
  const letter=t.form[(n>>3)%t.form.length],part=t.parts[letter],k=n&7,c=part.chords[k%part.chords.length],on=part.on,out=[]
  const chord=[c,c+2,c+4,...(t.sevenths?[c+6]:[])]
  // Swung quavers arrive late.
  const at=s=>t.swing&&s%4===2?s+t.swing*2:s
  if(on.includes('p'))for(const d of chord)out.push(['pad',pitch(t,d)+12,0,16,.5])
  if(on.includes('b'))for(let s=0;s<16;s++)if(t.bass[s]!=='.'){
    let e=s+1
    while(e<16&&t.bass[e]==='.')e++
    out.push(['bass',pitch(t,c+ +t.bass[s])-(t.root>46?12:0),at(s),Math.min(e-s,6)*.9,.8])
  }
  if(on.includes('a'))for(let s=0;s<16;s++)if(t.arp[s]!=='.'){
    const i=+t.arp[s]
    out.push(['arp',pitch(t,i<3?chord[i]:c+7)+24,at(s),2,.6])
  }
  // The last bar of a section fills into the next.
  for(let s=0;s<16;s++){
    if(on.includes('k')&&t.kick[s]==='x')out.push(['kick',0,at(s),2,1])
    if(on.includes('s')&&(t.snare[s]==='x'||(k===7&&s>=12&&s%2===0)))out.push(['snare',0,at(s),2,s>=12&&k===7?.6:1])
    if(on.includes('h')&&t.hat[s]==='x')out.push(['hat',0,at(s),1,s%4?.55:.9])
  }
  if(on.includes('l')){
    // A two-bar phrase, said twice in a section with a different answer the second time.
    const phrase=[0,1,0,2][k>>1],r=rnd(t.root*977+letter.charCodeAt(0)*131+phrase*17+(k&1)+1),notes=five[t.scale]
    let p=5+Math.floor(r()*4)
    for(let s=0;s<16;s+=2){
      const last=s===14&&(k&1)
      if(r()>(s%8?.55:.85)&&!last)continue
      p=Math.max(3,Math.min(11,p+Math.round(r()*4-2)))
      out.push(['lead',pitch(t,notes[p%5]+7*Math.floor(p/5))+12,at(s),last?2:r()<.3?4:2,.7])
    }
  }
  return out
}
// How far music steps back for a game sound, and for how many seconds.
export const ducks=Object.freeze({fall:[.2,1.6],tree:[.2,1.4],bank:[.45,.8],finish:[.3,2.4],cue:[.5,.5],voice:[.25,0],miss:[.5,.5],land:[.6,.4],jib:[.6,.4]})
const hz=m=>440*2**((m-69)/12)
const clamp=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0))
const join=(...n)=>{for(let i=1;i<n.length;i++)n[i-1].connect(n[i]);return n.at(-1)}
// Small speakers have no bass and little top: speaker mode sounds like one.
const band=speaker=>speaker?[260,5200]:[20,18000]
export class Music{
  // `sound` is the game's MountainSound: its context, master level and noise are used as they are.
  constructor(sound,env=globalThis){
    Object.assign(this,{sound,env,own:[],track:0,volume:.7,speaker:false,playing:false,at:0,next:0,timer:null,mix:null})
    // The important sounds of the mountain are heard over the music (audio.js calls this).
    sound.heard=(name,v)=>{const d=ducks[name];if(d&&!(name==='land'&&!(v>.3)))this.duck(d[0],name==='voice'?v:d[1])}
  }
  get ctx(){return this.sound.ctx}
  // The player's own songs follow the game's. They stay on this device and are forgotten when the page closes.
  get list(){return [...tracks,...this.own]}
  get song(){return this.list[this.track]}
  add(files){
    const songs=[...files].filter(f=>f.type.startsWith('audio/')).map(f=>({id:'own',name:f.name.replace(/\.\w+$/,''),mood:'Yours',file:f}))
    this.own=[...this.own,...songs]
    return songs.length
  }
  // One audio element, on the same path as the game's songs: volume, speaker, ducking and mute all apply.
  playFile(){
    if(!this.tape||this.taped!==this.ctx){
      this.taped=this.ctx;this.tape=new this.env.Audio()
      this.ctx.createMediaElementSource(this.tape).connect(this.hp)
      this.tape.addEventListener('loadedmetadata',()=>{if(this.song.file&&Number.isFinite(this.tape.duration))this.song.lasts=this.tape.duration;this.changed?.()})
      this.tape.addEventListener('ended',()=>{this.select(this.track+1);this.changed?.()})
    }
    const {file}=this.song
    if(this.loaded!==file){
      if(this.tape.src)this.env.URL.revokeObjectURL(this.tape.src)
      this.tape.src=this.env.URL.createObjectURL(file);this.loaded=file
    }
    this.playing=true
    this.tape.play().catch(e=>{if(e.name!=='AbortError'&&this.playing&&this.loaded===file){this.playing=false;this.changed?.('That song file cannot be played here.')}})
    return true
  }
  // The path every track takes, made once: speaker band, duck, volume, then the game's master.
  rig(){
    const ctx=this.ctx
    if(this.rigged===ctx)return
    this.rigged=ctx
    const [low,high]=band(this.speaker)
    this.hp=ctx.createBiquadFilter();this.hp.type='highpass';this.hp.frequency.value=low
    this.lp=ctx.createBiquadFilter();this.lp.type='lowpass';this.lp.frequency.value=high
    this.dip=ctx.createGain()
    this.vol=ctx.createGain();this.vol.gain.value=.9*this.volume
    join(this.hp,this.lp,this.dip,this.vol,this.sound.master)
  }
  // Starts inside the tap that asked for it (Safari), and only with the game's sound on.
  play(){
    if(this.playing)return true
    this.sound.unlock?.()
    if(!this.sound.master||!this.sound.enabled)return false
    this.rig()
    if(this.song.file)return this.playFile()
    const ctx=this.ctx
    this.mix=ctx.createGain()
    this.mix.gain.value=0;this.mix.gain.setTargetAtTime(1,ctx.currentTime,.03)
    // The pads share one soft filter.
    this.soft=ctx.createBiquadFilter();this.soft.type='lowpass';this.soft.frequency.value=1500;this.soft.Q.value=.4
    this.soft.connect(this.mix);this.mix.connect(this.hp)
    this.next=ctx.currentTime+.08
    this.playing=true
    this.timer=this.env.setInterval(()=>this.fill(),250)
    this.fill()
    return true
  }
  // What is already on its way fades with its own gain, so a pause is a pause at once.
  pause(){
    if(!this.playing)return
    this.playing=false
    if(this.song.file)return this.tape.pause()
    this.env.clearInterval(this.timer);this.timer=null
    const m=this.mix
    this.mix=null
    m.gain.setTargetAtTime(0,this.ctx.currentTime,.03)
    this.env.setTimeout(()=>{try{m.disconnect()}catch{}},300)
    // Back to the bar that was sounding.
    this.at=(this.at-1+bars(this.song))%bars(this.song)
  }
  toggle(){return this.playing?(this.pause(),false):this.play()}
  select(i){
    const was=this.playing
    this.pause()
    const n=this.list.length
    this.track=((Math.round(i)||0)%n+n)%n
    this.at=0
    if(this.tape)this.tape.currentTime=0
    return was?this.play():false
  }
  setVolume(v){
    this.volume=clamp(v)
    this.vol?.gain.setTargetAtTime(.9*this.volume,this.ctx.currentTime,.04)
  }
  setSpeaker(on){
    this.speaker=!!on
    if(!this.hp)return
    const [low,high]=band(this.speaker),t=this.ctx.currentTime
    this.hp.frequency.setTargetAtTime(low,t,.05);this.lp.frequency.setTargetAtTime(high,t,.05)
  }
  duck(depth,hold){
    if(!this.dip||!this.playing)return
    const g=this.dip.gain,t=this.ctx.currentTime
    g.cancelScheduledValues?.(t)
    g.setTargetAtTime(depth,t,.03);g.setTargetAtTime(1,t+hold,.35)
  }
  // Seconds into the track.
  position(){
    const t=this.song,total=seconds(t)
    if(t.file)return this.loaded===t.file?this.tape.currentTime:0
    if(!this.playing)return this.at*barSeconds(t)
    return (((this.at*barSeconds(t)-(this.next-this.ctx.currentTime))%total)+total)%total
  }
  // A quarter of a second at a time, the next bar is handed to the context. This
  // timer is all the music costs while it plays, and it is gone while it does not.
  fill(){
    const ctx=this.ctx,t=this.song
    if(!this.playing||!ctx)return
    // After the page slept the clock has moved on: start from now, not with a burst of late notes.
    if(this.next<ctx.currentTime-.05)this.next=ctx.currentTime+.05
    while(this.next<ctx.currentTime+.35){
      const step=barSeconds(t)/16
      for(const [who,note,s,len,level] of bar(t,this.at))this[who](hz(note),this.next+s*step,len*step,level)
      this.next+=barSeconds(t)
      this.at=(this.at+1)%bars(t)
    }
  }
  // One note of an oscillator: up, held and away.
  osc(type,f,t,d,vol,attack,out,detune=0){
    const ctx=this.ctx,o=ctx.createOscillator(),g=ctx.createGain()
    o.type=type;o.frequency.value=f
    if(detune&&o.detune)o.detune.value=detune
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+attack)
    g.gain.setTargetAtTime(0,t+Math.max(attack,d*.7),Math.max(.02,d*.18))
    join(o,g,out)
    o.start(t);o.stop(t+d*1.6+.2)
  }
  pad(f,t,d,l){
    const type=this.song.pad
    this.osc(type,f,t,d,.035*l,.3,this.soft,-6);this.osc(type,f,t,d,.035*l,.3,this.soft,6)
  }
  bass(f,t,d,l){this.osc(this.song.saw?'sawtooth':'triangle',f,t,d,(this.song.saw?.09:.17)*l,.012,this.song.saw?this.soft:this.mix)}
  arp(f,t,d,l){this.osc('triangle',f,t,d,.05*l,.006,this.mix)}
  lead(f,t,d,l){this.osc(this.song.lead,f,t,d,(this.song.lead==='square'?.035:.075)*l,.02,this.mix)}
  kick(f,t,d,l){
    const ctx=this.ctx,o=ctx.createOscillator(),g=ctx.createGain()
    o.type='sine';o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(46,t+.11)
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.3*l,t+.004);g.gain.exponentialRampToValueAtTime(.0003,t+.24)
    join(o,g,this.mix)
    o.start(t);o.stop(t+.3)
  }
  // Snare and hat are cuts of the game's own noise.
  hit(type,f,q,vol,d,t){
    const ctx=this.ctx,s=ctx.createBufferSource(),b=ctx.createBiquadFilter(),g=ctx.createGain()
    s.buffer=this.sound.white;b.type=type;b.frequency.value=f;b.Q.value=q
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.003);g.gain.exponentialRampToValueAtTime(.0003,t+d)
    join(s,b,g,this.mix)
    s.start(t,(t*7.3)%5);s.stop(t+d+.05)
  }
  snare(f,t,d,l){this.hit('bandpass',1900,.8,.11*l,.15,t);this.osc('triangle',190,t,.06,.05*l,.003,this.mix)}
  hat(f,t,d,l){this.hit('highpass',7200,.7,.035*l,.045,t)}
}
