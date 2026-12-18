// A worker for tests/park-fixes.test.js: the scripted plain pilot (park.js
// pilot(), straight 50-50s and airs, no spins, grabs, slides or presses)
// down a park line, for each [mountain, route, tuning, board] it is given.
// Posts [mountain, route, tuning, board, points, targets] for every one.
import {parentPort,workerData} from 'node:worker_threads'
import {makeCourse} from '../src/trails.js'
import {spawn,step,tick} from '../src/physics.js'
import {pilot} from '../src/park.js'
import {targets} from '../src/goals.js'

const {jobs,line}=workerData
const out=[]
for(const [n,i,t,b] of jobs){
  const c=makeCourse(n,i,t,'park'),r=spawn(c,b),u={steer:0}
  for(let k=0;k<200000&&!r.ended;k++){pilot(c,r,line,u);tick(r,c,u,step,false,undefined,{trickassist:true,gentle:true})}
  out.push([n,i,t,b,r.points,targets(c,b)])
}
parentPort.postMessage(out)
