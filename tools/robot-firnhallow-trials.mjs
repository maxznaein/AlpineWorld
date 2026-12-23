// Calibrate signs against Firnhallow's actual solids, contact and gear physics.
// The existing survey pilot is staged once and then only uses rider inputs.
import {pathToFileURL} from 'node:url'
import {ride} from './robot-tarnholt.mjs'
import {openCourse} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {firnhallowTrialSites} from '../src/firnhallow-trials.js'
export function rideFirnhallowTrials(id){
  const sites=firnhallowTrialSites().filter(s=>!id||s.id===id)
  if(!sites.length)throw new Error('Unknown Firnhallow trial: '+id)
  const c=openCourse(null,shape)
  return sites.flatMap(s=>[false,true].map(board=>ride(c,s,board)))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const rows=rideFirnhallowTrials(process.argv[2]);for(const r of rows)console.log(JSON.stringify(r))
  if(rows.some(r=>r.medal!=='gold'))process.exitCode=1
}
