// Private-room features only. Each descriptor owns checked input actions,
// ephemeral host state and its own response whitelist. No workspace ops.
import {gamesFeature} from './friend-games.js'
import {liftFeature} from './friend-lift.js'
import {openFeature} from './friend-open.js'
const features=[liftFeature,gamesFeature,openFeature]
// Only friend play reads this inline game. Ignore the separate config/art script:
// ZIP and standalone copies of identical game code must meet each other.
const gameScript=globalThis.document?.currentScript
let build
export function friendBuild(){
 if(build!==undefined)return build
 const source=gameScript?.textContent||''
 if(!source)return build=''
 let mark=2166136261;for(let i=0;i<source.length;i++)mark=Math.imul(mark^source.charCodeAt(i),16777619)
 return build=source.length+'.'+(mark>>>0).toString(36)
}
// Version 6 identifies both open-mountain maps and their distinct station sets.
export const friendWireVersion=6
export const friendExtraOp=op=>features.some(f=>f.ops.includes(op))
export function createFriendExtras(){
  const apply=features.map(f=>f.create())
  return context=>Object.assign({},...apply.map(f=>f(context)))
}
export function checkFriendExtras(raw,checked){return Object.assign({},...features.map(f=>f.check(raw,checked)))}
