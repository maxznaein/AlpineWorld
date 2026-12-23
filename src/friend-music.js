import {Music} from './phone-music.js'
// The song a friend plays on the speaker, heard by the riders near them in a
// room. The room only ever carries the song's number (race-protocol.js); the
// notes are played here, by a second copy of the phone's own player.
// shortcut: the song starts from its top when you first come near, not at the
// friend's own bar; send the bar too if two riders ever compare them out loud.
export const reach=40
// Full within three metres, gone at forty.
export const loud=d=>{const k=Math.max(0,Math.min(1,(reach-d)/(reach-3)));return k*k}
export class FriendMusic{
  constructor(sound,env=globalThis){
    const self=this
    this.sound=sound
    this.from=null
    this.player=new Music({get ctx(){return sound.ctx},get enabled(){return sound.enabled},get white(){return sound.white},get master(){return self.out}},env)
    this.player.speaker=true
    // Its level is set at `out`, so that it is never above the listener's own.
    this.player.volume=1
  }
  // Where it comes out: level, side, then the bus that steps back under a voice.
  exit(){
    const ctx=this.sound.ctx
    if(this.made===ctx)return
    this.made=ctx
    this.out=ctx.createGain();this.out.gain.value=0
    this.side=ctx.createStereoPanner?.()||null
    if(this.side)this.out.connect(this.side)
    ;(this.side||this.out).connect(this.sound.fx)
  }
  // Every frame, on every screen: no session means nobody to hear. Only the
  // nearest friend plays: two songs at once are noise, and twice the work.
  update(session,me,camera,volume,on=true){
    let best=null,near=reach
    if(on&&volume>0&&session?.room&&me&&this.sound.enabled&&this.sound.fx)for(const p of session.room.players){
      if(p.slot===session.room.self||!p.active||p.song==null)continue
      const at=session.samples.get(p.slot)?.at(-1)
      if(!at)continue
      const gap=Math.hypot(at.x-me.x,at.d-me.d,at.y-me.y)
      // The one already playing keeps its place until another is clearly nearer.
      const score=gap-(p.slot===this.from?5:0)
      if(score<near){near=score;best={slot:p.slot,song:p.song,gap,at}}
    }
    if(!best){
      if(this.from===null)return
      this.from=null
      this.player.pause()
      this.sound.aim('friend',this.out.gain,0,.05)
      return
    }
    this.exit()
    this.from=best.slot
    if(this.player.track!==best.song)this.player.select(best.song)
    if(!this.player.playing)this.player.play()
    this.sound.aim('friend',this.out.gain,volume*loud(best.gap),.12)
    if(!this.side)return
    // Which side of the picture the friend is on: along the camera's own right.
    const e=camera.matrixWorld.elements,x=best.at.x-e[12],y=best.at.y-e[13],z=-best.at.d-e[14]
    this.sound.aim('friendSide',this.side.pan,.85*(x*e[0]+y*e[1]+z*e[2])/Math.max(3,Math.hypot(x,y,z)),.12)
  }
}
