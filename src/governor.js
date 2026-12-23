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
export const rungOf=Object.freeze({ultra:0,high:1,medium:2,eco:4})
export const worst=rungs.length-1
// Slower than 44 frames a second is felt. Faster than 54 is smooth.
export const slowAt=22.5,smoothAt=18.5
const whole=(v,lo,hi,backup)=>Number.isInteger(v)&&v>=lo&&v<=hi?v:backup
// Where automatic starts before it has seen a frame: a touch screen is
// taken for a phone or tablet. `saved` is where it settled last time.
export const firstRung=({touch=false,saved=null}={})=>whole(saved,1,worst,touch?2:1)
// A browser held to 30 frames a second (iOS Low Power Mode, a phone too hot,
// a page in a frame not yet tapped) shows every frame 33 ms apart however light
// the picture. That is the screen's pace, not the graphics' cost: no frame
// gap under `quick` for `capAfter` ms of frames and the pace is taken as a cap.
// Safari stamps a frame when it runs, not at the vsync, so a frame a few ms
// late is followed by a short gap, never by two unless it is a period late:
// only `quickRun` short gaps in a row are quick frames, and gaps are read as
// whole display periods (`period`).
export const quick=25,capAfter=6000,quickRun=3,period=1000/60
export function createGovernor({start=1,best=1}={}){
  best=whole(best,0,worst,1)
  let rung=whole(start,best,worst,max(best,1))
  // `ceiling` is the best rung still worth trying; one that could not be
  // held is not tried again this session.
  let ceiling=best,window=[],span=0,hold=0,calm=0,tried=-1,since=Infinity,stalls=0
  // The pace: time since a quick frame, the quickest gap since, the rung then
  // (`anchor`), and the rung before steps taken on frames that only kept pace (`undo`).
  let prev=-1,slowFor=0,pace=Infinity,capped=false,anchor=rung,undo=-1,quicks=0
  const settle=()=>{window=[];span=0;hold=400;stalls=0}
  // Limits for a capped screen: a frame is slow once it misses the cap's own pace.
  const slowLimit=()=>capped?max(slowAt,pace*1.3):slowAt
  const smoothLimit=()=>capped?max(smoothAt,pace*1.15):smoothAt
  return {
    get rung(){return rung},
    get ceiling(){return ceiling},
    get capped(){return capped},
    // What to remember for the next launch. While the pace is in doubt it is
    // the rung of the last quick frame, so a capped session leaves no mark.
    get keep(){return slowFor>400||capped?anchor:rung},
    // Every animation frame, drawn or not, with its timestamp. Only the pace is read.
    beat(t){
      const ms=t-prev
      prev=t
      if(!(ms>0)||ms>100)return rung
      if(ms<quick){
        if(++quicks<quickRun)return rung
        slowFor=0;pace=Infinity;anchor=rung;undo=-1
        if(capped){capped=false;settle()}
        return rung
      }
      quicks=0
      slowFor+=ms;pace=min(pace,max(2,Math.round(ms/period))*period)
      if(!capped&&slowFor>capAfter){
        capped=true
        // Steps taken before the cap was known bought nothing: put them back.
        if(undo>=0&&undo<rung){rung=undo;settle()}
        undo=-1
      }
      return rung
    },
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
      window.sort((a,b)=>a-b)
      const slow=window[floor(window.length*.8)],fast=window[floor(window.length*.1)]
      settle();hold=0
      if(slow>slowLimit()){
        calm=0
        if(tried===rung&&since<15000)ceiling=min(worst,rung+1)
        // Every frame a steady 30 a second: maybe the graphics, maybe a cap. Stepped all the same, and undone if it proves a cap.
        if(!capped&&slowFor>0&&fast>=quick&&slow<=40&&undo<0)undo=rung
        if(rung<worst){rung=min(worst,rung+(slow>max(45,slowLimit()*1.4)?2:1));settle()}
      }else if(slow<smoothLimit())calm++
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
      ceiling=best;calm=0;tried=-1;since=Infinity;anchor=rung;undo=-1
      settle()
      return rung
    }
  }
}

// Give the loading card a paint opportunity between expensive mountain builders.
// A hidden tab (or a headless test that suspends rAF) must not strand a load.
export function nextPaint(env=globalThis){
  return new Promise(done=>{
    if(!env.requestAnimationFrame||env.document?.hidden){env.setTimeout(done,0);return}
    let finished=false,frame
    const end=()=>{if(finished)return;finished=true;env.clearTimeout(timer);env.cancelAnimationFrame?.(frame);done()}
    const timer=env.setTimeout(end,96)
    frame=env.requestAnimationFrame(()=>env.setTimeout(end,0))
  })
}
// Use an actual task boundary for CPU work. On a congested GPU, waiting for
// a new display callback after *each* slice needlessly idles the JS thread.
// The first card still gets its real paint; input, compositor and rAF remain
// free to run between subsequent slices. No gameplay timestamps are changed.
export function yieldLoadTask(env=globalThis){
  return env.scheduler?.yield?env.scheduler.yield():new Promise(done=>env.setTimeout(done,0))
}
export function loadPacer({stage,paint,pause=paint,now=()=>performance.now(),budget=12}){
  let last=-Infinity
  return async(label,force=false)=>{
    if(!force&&now()-last<budget)return
    stage(label)
    await (force?paint:pause)()
    last=now()
  }
}
// First frame only. Poll the GPU without blocking the main thread or spending
// forever on a lost/slow context. Never finish(), never affect the skiing loop.
export async function settleDraw(gl,paint,now=()=>performance.now()){
  if(!gl?.fenceSync||!gl.clientWaitSync||gl.isContextLost?.())return
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
  if(!fence)return
  try{
    gl.flush()
    const start=now()
    while(!gl.isContextLost?.()&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED&&now()-start<1800)await paint()
  }finally{gl.deleteSync(fence)}
}

// Only read KHR's explicitly nonblocking completion flag. Do not ask for
// link status, block for a missing extension, or poll a replaced scene.
export async function settlePrograms(gl,ext,programs,current,paint,now=()=>performance.now(),cap=650){
  if(!ext||!gl||!current()||gl.isContextLost())return
  const pending=new Set(programs.filter(Boolean)),start=now()
  while(pending.size&&current()&&!gl.isContextLost()&&now()-start<cap){
    for(const program of pending){
      if(gl.getProgramParameter(program,ext.COMPLETION_STATUS_KHR))pending.delete(program)
    }
    if(pending.size)await paint()
  }
}

// A start signal lasts real foreground time, not a fixed number of rendered frames.
// The caller still caps *all* physics advancement to its existing 160 ms.
// Pause/visibility handlers reset the frame clock before the next ready frame.
export const launchClock=(remaining,frameMs)=>remaining-(Number.isFinite(frameMs)?Math.max(0,frameMs)/1000:0)
