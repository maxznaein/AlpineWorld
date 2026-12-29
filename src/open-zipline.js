// The zipline of Merrowfell: from the first bend of Landfall straight off the headwall and over the hollow, down to
// Slack Water on the shelf. Skiing under the yellow arch hooks the rider on. Tuck goes faster, brake slower, steering swings.
// Pure and three-free: open-zipline-view.js draws it.
import {clamp,mix} from './trails.js'
const {abs,hypot,max,min,sin,cos,sqrt,atan2}=Math

// `from`, `to`: [d, x] of the arch and of the end; `half` is how far to the side the arch still catches. The cable runs
// `hang` metres above the feet, and hangs through by `sag` of its length.
export const zip={map:'merrowfell',name:'Headwall Zipline',from:[384,-240],to:[1110,-138],half:4.4,hang:2.7,sag:.012,lift:.35}
const [d0,x0]=zip.from,[d1,x1]=zip.to
export const long=hypot(d1-d0,x1-x0),heading=atan2(x1-x0,d1-d0)
const key='alpineworld.zipline.v1',ux=sin(heading),ud=cos(heading)
// Where the feet are, `s` metres along: the cable less `hang`.
export function along(c,s,out={}){
  const k=s/long,a=c.heightAt(x0,d0)+zip.lift,b=c.heightAt(x1,d1)
  out.x=x0+ux*s;out.d=d0+ud*s;out.y=mix(a,b,k)-4*zip.sag*long*k*(1-k)
  out.fall=(a-b)/long+4*zip.sag*(1-2*k)
  return out
}

export function createZipline(storage,map){
  const here=map.id===zip.map,p={}
  let best=0,was=null,told=false
  try{const v=+storage.getItem(key);if(v>5&&v<1e4)best=v}catch{}
  const z={on:false,s:0,speed:0,time:0,sway:0,swing:0,
    stop(){z.on=false;was=null},
    // One step on the cable in place of the ordinary step of the ride; false when the rider is on the snow.
    ride(r,c,u,dt,emit,free){
      if(!here)return false
      const say=(text,level,seconds)=>emit('work',{text,level,seconds})
      if(!z.on){
        const s=(r.x-x0)*ux+(r.d-d0)*ud,side=abs((r.x-x0)*ud-(r.d-d0)*ux),before=was
        was=s
        if(!free||r.crash||r.down>0)return false
        const far=hypot(r.x-x0,r.d-d0)
        if(far>170)told=false
        else if(far<120&&s<-8&&!told){told=true;say('Zipline · Ski under the yellow arch','',4)}
        if(before==null||before>=0||s<0||s-before>3||side>zip.half||r.y-r.ground>1.5)return false
        Object.assign(z,{on:true,s,speed:clamp(r.speed,4,18),time:0,sway:0,swing:0,dx:r.x-x0-ux*s,dd:r.d-d0-ud*s})
        say('Tuck to speed up · Brake to slow · Steer to swing','good',4)
      }
      u.jump=false;z.time+=dt
      along(c,z.s,p)
      const drag=u.brake?.0135:u.tuck?.0026:.0042
      z.speed=max(3,z.speed+(9.81*p.fall-drag*z.speed**2)*dt)
      z.speed=min(z.speed,sqrt(100+10*max(0,long-z.s)))
      z.s+=z.speed*dt
      z.swing+=(-3.6*sin(z.sway)-.7*z.swing+1.1*clamp(u.steer||0,-1,1))*dt;z.sway+=z.swing*dt
      // The first moment brings the rider in from wherever under the arch they were.
      along(c,z.s,p)
      const ease=max(0,1-z.time/.6)**2,out=zip.hang*sin(z.sway)
      const ground=c.heightAt(p.x,p.d),y=p.y+zip.hang*(1-cos(z.sway))
      Object.assign(r,{x:p.x+z.dx*ease+ud*out,d:p.d+z.dd*ease-ux*out,speed:z.speed,yaw:heading,turn:0,edge:0,skid:0,vy:0,bank:z.sway,
        pitch:-.05,contact:false,sit:1,jump:0,air:0,tuck:0,brake:0,length:r.length+z.speed*dt,top:max(r.top,z.speed),time:r.time+dt,switch:false})
      r.y=max(y,c.heightAt(r.x,r.d)+.05)
      // The camera follows the rider and not the ground far below.
      r.ground=r.y
      c.follow?.(r)
      if(z.s>long*.5&&y<ground+.25||z.s>=long){
        const time=+z.time.toFixed(2),old=best;z.stop()
        r.y=r.ground=c.heightAt(r.x,r.d);Object.assign(r,{sit:0,bank:0,contact:true,land:.5})
        const better=!(old&&old<=time)
        if(better){best=time;try{storage.setItem(key,String(time))}catch{}}
        say('Zipline '+time.toFixed(1)+' s'+(better?' · New best':' · Best '+old.toFixed(1)+' s'),'good',4)
      }
      return true
    },
    hud:()=>z.on?zip.name+' · '+Math.round(max(0,long-z.s))+' m to go':'',
    text:()=>here&&best?'zipline in '+best.toFixed(1)+' s':'',
    marks:()=>here?[{x:x0,d:d0,name:zip.name+' · Ski under the yellow arch',ink:'#e0a800'}]:[]
  }
  return z
}
