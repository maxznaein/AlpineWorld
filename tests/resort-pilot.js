import {makeCourse} from '../src/trails.js'
import {spawn} from '../src/physics.js'
import {encodeState,startOffset,decodeState,validPose} from '../src/race-protocol.js'
import {cleanWork,checkpoint,reportWork} from '../src/resort.js'
import {startWork,workFor} from '../src/work.js'
import {shiftScene} from '../src/resort-ui.js'

// Work a whole shift with the job's own scripted rider, collecting the
// packets a browser would send about every quarter second. Nothing here
// is handed a result: the score comes from what the run measured.
// `scene` is a shift's weather and light ({day, night}), as the lodge sends them.
export function skiShift(n,r,tuning,role,seed,board=false,lane=0,keep=false,care=1,scene=null){
  const c=scene?shiftScene({n,r,tuning,mode:'free',...scene}):makeCourse(n,r,tuning,'free')
  const skier=spawn(c,board)
  skier.x=lane
  skier.y=skier.ground=c.heightAt(lane,0)
  const run=startWork(workFor(role),c,skier,seed)
  const packets=[]
  let last
  for(let i=0;i<120*900&&!skier.ended;i++){
    run.tick(skier,c,run.pilot(skier,care),1/120,true,()=>{})
    if(i%32===0||skier.ended){
      const pose=encodeState(skier),work=checkpoint(run)
      if(!validPose(pose,c.length)||!cleanWork(work,role,decodeState(pose),c.length))
        throw Error('Invalid '+role+' packet on '+n+'-'+r+' at '+skier.d+' '+JSON.stringify({pose,work}))
      last={pose,work,finish:skier.ended&&skier.d>=c.length}
      if(keep)packets.push(last)
    }
  }
  const score=reportWork(role,seed,last.work,[])
  return {skier,c,run,last,packets,score}
}
export function pilotRoom(room,keep=false,care=1){
  const self=room.players.find(p=>p.slot===room.self),{n,r,tuning,day,night}=room.course
  return skiShift(n,r,tuning,self.role,room.resort.seed,self.gear.board,startOffset(room),keep,care,day?{day,night}:null)
}
