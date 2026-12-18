// Run with Node from the matching AlpineWorld Source folder. Write into the kit.
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const {makeCourse}=await import(pathToFileURL(resolve('src/trails.js')))
const c=makeCourse(0,0,{},'free')
if(c.name!=='Suncrest'||c.seed!==131)throw Error('Unexpected piste')
const out=Buffer.alloc(1009*253*2),mask=Buffer.alloc(1009*253)
let lo=Infinity,hi=-Infinity
for(let j=0;j<=252;j++)for(let i=0;i<=1008;i++){
 const d=i*1.125-54,right=(j-126)*1.125,h=c.heightAt(right,d)
 lo=Math.min(lo,h);hi=Math.max(hi,h)
 const k=j*1009+i
 out.writeUInt16LE(Math.round(32768+(h+100)*128),2*k)
 mask[k]=Math.round(255*Math.max(0,Math.min(1,.5+(c.half(d)-Math.abs(right-c.center(d)))/1.8)))
}
console.log('terrain metres',lo,hi)
writeFileSync(new URL('Suncrest.r16',import.meta.url),out)
writeFileSync(new URL('Piste.r8',import.meta.url),mask)
