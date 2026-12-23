// The things to find or do on an open mountain (open-mountain.js `finds`), and what is kept of them: per id the best
// time in seconds, the longest jump in metres, or 1 for a place found. A key of its own each: nothing else is read or written.
import {tick} from './physics.js'
const {hypot,round,abs}=Math

const say=(f,v)=>f.name+(f.kind==='line'?' '+v.toFixed(2)+' s':f.kind==='jump'?' '+round(v)+' m':'')
export function createFinds(storage,{id:name,finds},ride=tick){
  const best={},key='alpineworld.'+name+'.v1'
  try{const v=JSON.parse(storage.getItem(key));for(const {id} of finds)if(v?.[id]>0&&v[id]<1e4)best[id]=+v[id]}catch{}
  const keep=(id,v)=>{best[id]=v;try{storage.setItem(key,JSON.stringify(best))}catch{}}
  let rider=null,start=null,flight=null,near={} // near a view: 1 told to stop, 2 has stopped
  const steps={cabin:(...a)=>steps.place(...a),
    // From one arch to the other, between their posts. Whoever goes back up by a lift has given up.
    line(f,r,c,{d,t},emit){
      const [from,to]=c.plan().arches,passed=a=>d<a.d&&r.d>=a.d?abs(r.x-a.x)<a.half+4.1?1:-1:0,at=v=>r.time-(r.time-t)*(r.d-v)/(r.d-d)
      if(r.d<f.from)start=null
      if(passed(from)>0){start=at(f.from);emit('work',{text:f.name+' \u00b7 Go',level:'good',seconds:1.6})}
      const over=start!=null&&passed(to)
      if(!over)return
      const time=at(f.to)-start,old=best[f.id];start=null
      if(over<0)return emit('work',{text:f.name+' \u00b7 Past the finish',level:'',seconds:2})
      if(!(old<=time))keep(f.id,time)
      emit('work',{text:say(f,time)+(old<=time?' \u00b7 Best '+old.toFixed(2)+' s':' \u00b7 New best'),level:'good',seconds:4})
    },
    // Measured from the lip to where the rider lands, and it counts only if they stay on their feet.
    jump(f,r,c,{d},emit){
      if(d<f.at[0]&&r.d>=f.at[0]&&c.kicker.on()&&!r.contact)flight={x:r.x,d:r.d,y:r.y,m:0,t:0}
      if(!flight)return
      if(r.down>0||r.crash)flight=null
      else if(r.contact){
        if(!flight.m){flight.m=hypot(r.x-flight.x,r.d-flight.d,r.y-flight.y);flight.t=r.time}
        if(r.time-flight.t<.6)return
        const m=flight.m,old=best[f.id];flight=null
        if(m<6)return
        if(!(old>=m))keep(f.id,m)
        emit('work',{text:say(f,m)+(old>=m?' \u00b7 Best '+round(old)+' m':' \u00b7 New best'),level:'good',seconds:4})
      }
    },
    // A hut in the woods, or any other place worth finding.
    place(f,r,c,was,emit){
      if(best[f.id]||hypot(r.x-f.at[1],r.d-f.at[0])>16)return
      keep(f.id,1);emit('work',{text:'You found '+f.name,level:'good',seconds:4})
    },
    view(f,r,c,was,emit){
      const gap=hypot(r.x-f.at[1],r.d-f.at[0])
      if(gap>40)near[f.id]=0
      else if(gap<20&&r.contact&&r.speed<.5&&near[f.id]!==2){
        near[f.id]=2;if(!best[f.id])keep(f.id,1)
        emit('work',{text:f.name+' \u00b7 '+round(c.m.summit+r.y)+' m',level:'good',seconds:4})
      }else if(!near[f.id]){near[f.id]=1;emit('work',{text:f.name+' \u00b7 Stop for the view',level:'',seconds:2.4})}
    }
  }
  return {
    best,
    tick(r,c,u,dt,assist,emit,prefs){
      if(r!==rider){rider=r;start=flight=null;near={}}
      const was={d:r.d,t:r.time}
      ride(r,c,u,dt,assist,emit,prefs)
      for(const f of finds)steps[f.kind](f,r,c,was,emit)
    },
    // Under the name of the mountain, while the clock runs.
    hud:r=>start==null?'':finds.find(f=>f.kind==='line').name+' \u00b7 '+(r.time-start).toFixed(1)+' s',
    text(){
      const found=finds.filter(f=>best[f.id])
      return found.length+' of '+finds.length+' found'+(found.length?': '+found.map(f=>say(f,best[f.id])).join(', '):'')
    }
  }
}
