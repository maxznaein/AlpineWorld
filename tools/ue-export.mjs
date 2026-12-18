import {makeCourse,mountains} from '../src/trails.js'
import {gondolaLine} from '../src/gondola.js'
import {mkdirSync,writeFileSync} from 'node:fs'
const out=process.argv[2]||'build/UE'
mkdirSync(out,{recursive:true})
const csv=(name,rows)=>writeFileSync(out+'/'+name+'.csv',rows.map(row=>row.join(',')).join('\n')+'\n')
const catalog=[['Name','MountainId','Route','Piste','DisplayedM','DropM','Gates']]
for(const [i,m] of mountains.entries())for(let j=0;j<m.runs.length;j++){
 const c=makeCourse(i,j)
 catalog.push([m.id+'_'+j,m.id,j,JSON.stringify(c.name),c.distance,c.drop,c.gates.length])
}
csv('Runs',catalog)
const c=makeCourse(),line=gondolaLine(c)
const cm=v=>Math.round(v*10000)/100
const xyz=(d,x)=>[cm(d),cm(x),cm(c.heightAt(x,d))]
let dist=0
const track=[['Name','X','Y','Z','HalfWidth','ArcCm']]
const strip=[]
for(let d=0;d<=c.length;d++){
 const x=c.center(d),h=c.half(d),z=c.heightAt(x,d),px=c.center(d-1)
 if(d)dist+=Math.hypot(1,x-px,z-c.heightAt(px,d-1))
 track.push(['S'+d,...xyz(d,x),cm(h),cm(dist)])
 strip.push(Array.from({length:33},(_,i)=>xyz(d,x+h*(i-16)/16)))
}
csv('Suncrest',track)
csv('Gates',[['Name','X','Y','Z','HalfWidth','Red'],...c.gates.map(g=>['G'+(g.index+1),...xyz(g.d,g.x),cm(g.half),+g.red])])
csv('Cable',[['Name','X','Y','Z'],...Array.from({length:line.length+1},(_,s)=>['C'+s,cm(line.at(s).d),cm(line.at(s).x),cm(line.ropeY(s))])])
csv('Towers',[['Name','X','Y','GroundZ','TopZ'],...line.towers.map((t,i)=>['T'+i,cm(t.d),cm(t.x),cm(t.ground),cm(t.y)])])
writeFileSync(out+'/strip.json',JSON.stringify(strip))
console.log(catalog.length-1,dist)
import {script,people} from '../src/saga.js'
writeFileSync(out+'/FallLine.json',JSON.stringify({people,script},null,2))
const lines=[['Name','Chapter','Speaker','Text','Age','State']]
function collect(value,path,chapter){
 if(Array.isArray(value)&&typeof value[0]==='string'&&Object.hasOwn(people,value[0])&&typeof value[1]==='string'){
  lines.push([path,chapter.id,value[0],'"'+value[1].replaceAll('"','""')+'"',chapter.age,'Unrecorded'])
 }else if(value&&typeof value==='object')for(const [key,child] of Object.entries(value))collect(child,path+'_'+key,chapter)
}
for(const item of script)collect(item,item.id,item)
csv('Dialogue',lines)
console.log(script.length,lines.length-1)
