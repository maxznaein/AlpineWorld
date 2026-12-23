// Film booms are placed from the subject outward, never by flying a camera through scenery.
// The game's sorted near-field colliders cover terrain props but not moving lift carriers.
// Sample the whole carrier envelope once per loaded lift, not animated meshes each frame.
const lifts=new WeakMap(),clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export function liftVolumes(w){
  const lift=w?.lift,c=w?.c
  if(!lift||!c)return []
  if(lifts.has(lift))return lifts.get(lift)
  const rows=[]
  const put=(x,d,bottom,top,r)=>{if([x,d,bottom,top,r].every(Number.isFinite))rows.push({x,d,bottom,top,r})}
  const pole=(x,d,top,r)=>put(x,d,c.heightAt(x,d)-2,top+1,r)
  function along(n,at){const steps=Math.max(1,Math.ceil(n/3));for(let i=0;i<=steps;i++)at(n*i/steps)}
  function chair(v){
    const tr=v?.track;if(!tr)return
    along(tr.total,s=>{const p=tr.sample(s).point;put(p.x,-p.z,p.y-3.2,p.y+.8,3.6)})
    for(const p of tr.nodes)pole(p.x,-p.z,p.y,2)
  }
  function gondola(v){
    const g=v?.line;if(!g?.ropeY)return
    along(g.length,s=>{const y=g.ropeY(s);for(const side of [-3,3]){const p=g.at(s,side);put(p.x,p.d,y-4,y+.8,3.5)}})
    for(const p of g.towers)pole(p.x,p.d,p.y,2.5)
    for(const st of [0,g.length])for(let i=-3;i<=17;i+=3){const s=st+(st?-i:i),p=g.at(s);pole(p.x,p.d,g.ropeY(clamp(s,0,g.length))+3,6.8)}
  }
  function tow(v){
    const q=v?.line;if(!q?.at)return
    along(q.d1-q.d0,k=>{const d=q.d0+k,x=q.at(d),h=c.heightAt(x,d);put(x,d,h-.3,h+7,3.8)})
  }
  if(lift.all){for(const l of lift.all){if(l.kind==='chair')chair(l.view);else if(l.kind==='gondola')gondola(l.view);else tow(l.view)}}
  else{
    chair(lift.chairs);gondola(lift.chairs?.gondola);tow(lift.chairs?.drag)
    if(lift.sample&&lift.ends){along(160,s=>{const p=lift.sample(s/160);put(p.x,-p.z,p.y-4,p.y+1,5.2)})
      for(const p of lift.ends)pole(p.x,-p.z,p.y,1.4)}
  }
  rows.sort((a,b)=>a.d-b.d);rows.reach=8;lifts.set(lift,rows);return rows
}
export function clearBoom(c,a,b,extra=[]){
  const dx=b.x-a.x,dy=b.y-a.y,dd=b.d-a.d,h2=dx*dx+dd*dd,len=Math.hypot(dx,dy,dd);let t=1
  const room=.38,margin=room/Math.max(.01,len)
  // Checking short steps catches a lip between endpoints, not only at the lens.
  const steps=Math.max(1,Math.ceil(Math.sqrt(h2)/.55))
  for(let i=1;i<=steps;i++){const u=i/steps
    if(a.y+dy*u<c.heightAt(a.x+dx*u,a.d+dd*u)+room){t=Math.max(0,(i-1)/steps-margin);break}}
  for(const src of [c.solids?.view||c.trees||[],extra]){
    const pad=(src.reach||12)+4,end=Math.max(a.d,b.d)+pad;let lo=0,hi=src.length
    while(lo<hi){const m=lo+hi>>1;if(src[m].d<Math.min(a.d,b.d)-pad)lo=m+1;else hi=m}
    for(let i=lo;i<src.length&&src[i].d<end;i++){
      const p=src[i],r=(p.r||.5)+room,ex=a.x-p.x,ed=a.d-p.d,R=ex*ex+ed*ed-r*r
      let near=0,far=t
      if(h2>1e-10){const dot=dx*ex+dd*ed,disc=dot*dot-h2*R;if(disc<0)continue
        const half=Math.sqrt(disc);near=Math.max(near,(-dot-half)/h2);far=Math.min(far,(-dot+half)/h2)
      }else if(R>0)continue
      if(far<near)continue
      const ground=p.bottom??c.heightAt(p.x,p.d)-room,top=(p.top??c.heightAt(p.x,p.d)+(p.h||2))+room
      if(Math.abs(dy)<1e-9){if(a.y<ground||a.y>top)continue}
      else{const y0=(ground-a.y)/dy,y1=(top-a.y)/dy;near=Math.max(near,Math.min(y0,y1));far=Math.min(far,Math.max(y0,y1))}
      if(near<=far&&far>0.00001)t=Math.min(t,Math.max(0,near-margin))
    }
  }
  return {x:a.x+dx*t,y:a.y+dy*t,d:a.d+dd*t}
}
