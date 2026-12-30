// The avalanche on the Back Side of Firnhallow. Skiing between the two red flags sets it off; it chases the rider
// down the gully, past The Long Step and through Blue Alley, and runs out above the trees. Pure and three-free:
// open-avalanche-view.js draws it.
import {gully} from './open-firnhallow.js'
import {clamp,mix,smooth} from './trails.js'
const {abs,max,min}=Math

// `half`: from the middle to either side of the slide. `gate`, `end`: metres down the hill.
export const slide={map:'firnhallow',name:'Back Side avalanche',gate:340,end:1480,half:34,flags:5}
export const middle=gully
// How far the snow at the sides runs ahead of the middle, `u` from -1 to 1 across it: the rider sees the walls come down first.
// They need the first seconds to get there, so a rider who turns off at once is out of it in time.
export const reach=(u,time=99)=>95*min(1.3,abs(u))**3*smooth(3,11,time)
const key='alpineworld.avalanche.v1',lead=55,hold=2,buried=1.5
// Metres a second: quick on the steep half, slower where the gully flattens and the rider has to thread the alley.
const flat=d=>smooth(850,1050,d),pace=d=>mix(11.2,6.8,flat(d))
// Nobody gets further ahead than this: a fall always matters.
const leash=d=>mix(58,40,flat(d))

export function createAvalanche(storage,map){
  const here=map.id===slide.map
  let best=0,was=null,told=false
  try{const v=+storage.getItem(key);if(v>0&&v<1e4)best=v}catch{}
  const a={phase:'',front:0,speed:0,time:0,clock:0,gap:0,
    get best(){return best},
    // Where a buried rider starts again, and whether it is time to.
    again:{x:middle(slide.gate-18),d:slide.gate-18},
    get due(){return a.phase==='buried'&&a.clock>buried},
    stop(){a.phase='';was=null},
    // Looks on after the ordinary step of the ride. `free`: nothing else is going on.
    step(r,dt,emit,free){
      if(!here)return
      const say=(text,level,seconds)=>emit('work',{text,level,seconds}),off=abs(r.x-middle(r.d)),from=was;was=r.d
      a.clock+=dt
      if(a.phase==='buried')return
      if(a.phase==='run'){
        a.time+=dt
        if(a.time>hold){
          const spare=r.d-a.front-leash(a.front),want=spare>0?max(pace(a.front),min(24,r.speed+spare*.12)):pace(a.front)
          a.speed=min(want,a.speed+5*dt);a.front+=a.speed*dt
        }
        a.gap=r.d-a.front-reach((r.x-middle(r.d))/slide.half,a.time)
        if(off>slide.half*1.15){a.stop();return say('You got out of its way · Outrun it for a time','',3.5)}
        if(r.d>=slide.end){
          const time=+a.time.toFixed(2),old=best;a.stop()
          const better=!(old&&old<=time)
          if(better){best=time;try{storage.setItem(key,String(time))}catch{}}
          return say('You outran it! '+time.toFixed(1)+' s'+(better?' · New best':' · Best '+old.toFixed(1)+' s'),'good',5)
        }
        if(a.gap<=0){a.phase='buried';a.clock=0;say('Buried! Back to the red flags','bad',3)}
        return
      }
      if(!free)return
      const gate=slide.gate-r.d
      if(gate<0||gate>140||off>60)told=false
      else if(gate<90&&!told){told=true;say('Avalanche slope · Ski between the red flags to set it off','',4)}
      if(from!=null&&from<slide.gate&&r.d>=slide.gate&&r.d-from<5&&off<slide.flags){
        Object.assign(a,{phase:'run',front:slide.gate-lead,speed:0,time:0,clock:0,gap:lead})
        say('The slope has broken loose. Stay in the gully and outrun it!','bad',4)
      }
    },
    hud:()=>a.phase==='run'?slide.name+' · '+max(0,Math.round(a.gap))+' m behind you':'',
    // The first moment, when the camera looks back at it.
    get wakes(){return a.phase==='run'&&a.time<hold+.4},
    // How near it sounds, 0 to 1.
    get roar(){return a.phase?clamp(1.15-a.gap/90,.25,1):0},
    text:()=>here&&best?'avalanche outrun in '+Math.round(best)+' s':'',
    marks:()=>here?[{x:middle(slide.gate),d:slide.gate,name:slide.name+' · Ski between the red flags',danger:true}]:[]
  }
  return a
}
