// Automatic graphics. The game's own work is a few milliseconds a frame;
// what makes a tablet stutter is how many pixels are shaded and how dearly.
// This watches real frame times while riding and trades picture for
// smoothness one rung at a time. Pure: no DOM and no Three.js.
const {min,max,floor}=Math
// From the best picture to the cheapest. `quality` is the forest and effects
// tier the rest of the game already knows; `pixels` the most the canvas may
// hold; `shadow` the shadow map size (0 is none) and `soft` its filtering;
// `detail` goes to setDetail() on the snow field and the particles.
export const rungs=Object.freeze([
  {name:'Ultra',quality:'ultra',pixels:6280000,shadow:3072,soft:true,detail:2},
  {name:'High',quality:'high',pixels:2360000,shadow:2048,soft:true,detail:1},
  {name:'Medium',quality:'high',pixels:1500000,shadow:1024,soft:false,detail:1},
  {name:'Light',quality:'eco',pixels:1000000,shadow:1024,soft:false,detail:0},
  {name:'Battery',quality:'eco',pixels:770000,shadow:0,soft:false,detail:0},
  {name:'Minimum',quality:'eco',pixels:420000,shadow:0,soft:false,detail:0}
].map(Object.freeze))
// The three settings a player can pick by hand.
export const rungOf=Object.freeze({ultra:0,high:1,eco:4})
export const worst=rungs.length-1
// Slower than 44 frames a second is felt. Faster than 54 is smooth.
export const slowAt=22.5,smoothAt=18.5
const whole=(v,lo,hi,backup)=>Number.isInteger(v)&&v>=lo&&v<=hi?v:backup
// Where automatic starts before it has seen a frame: a touch screen is
// taken for a phone or tablet. `saved` is where it settled last time.
export const firstRung=({touch=false,saved=null}={})=>whole(saved,1,worst,touch?2:1)
export function createGovernor({start=1,best=1}={}){
  best=whole(best,0,worst,1)
  let rung=whole(start,best,worst,max(best,1))
  // `ceiling` is the best rung still worth trying; one that could not be
  // held is not tried again this session.
  let ceiling=best,window=[],span=0,hold=0,calm=0,tried=-1,since=Infinity,stalls=0
  const settle=()=>{window=[];span=0;hold=400;stalls=0}
  return {
    get rung(){return rung},
    get ceiling(){return ceiling},
    // One drawn frame of riding, in milliseconds since the frame before.
    // Returns the rung to use from now on. Only ever steps down: a better
    // picture is tried between runs (rest), never in the middle of a turn.
    feed(ms){
      if(!(ms>0))return rung
      // One long frame is a stall (the tab was hidden, a mountain loaded) and
      // says nothing about the picture. Three in a row is a crawl.
      if(ms>400&&++stalls<3)return rung
      if(ms<=400)stalls=0
      if(hold>0&&ms<=400){hold-=ms;return rung}
      window.push(ms);span+=ms;since+=ms
      if((span<700||window.length<8)&&stalls<3)return rung
      // The slow end of the last second, so one hitch does not count and a steady crawl does.
      const slow=window.sort((a,b)=>a-b)[floor(window.length*.8)]
      settle();hold=0
      if(slow>slowAt){
        calm=0
        if(tried===rung&&since<15000)ceiling=min(worst,rung+1)
        if(rung<worst){rung=min(worst,rung+(slow>45?2:1));settle()}
      }else if(slow<smoothAt)calm++
      else calm=0
      return rung
    },
    // Between runs. After a long smooth spell, try one rung better.
    rest(){
      if(calm>=8&&rung>ceiling){rung--;tried=rung;since=0;calm=0}
      settle()
      return rung
    },
    // The player picked a setting by hand, or automatic was switched back on.
    set(r,top=best){
      best=whole(top,0,worst,best)
      rung=whole(r,0,worst,rung)
      ceiling=best;calm=0;tried=-1;since=Infinity
      settle()
      return rung
    }
  }
}
