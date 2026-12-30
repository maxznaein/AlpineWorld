// The small wing of Tarnholt: speed riding. Skiing under the blue arch beside Wanderer opens it, the rider lifts off and
// flies down over the pistes to the rings on the Skylark piste. Steering banks it, tuck dives, brake floats, and braking just over
// the snow trades the last speed for a soft landing. Pure and three-free: open-wing-view.js draws it.
import {clamp,damp} from './trails.js'
import {contact} from './solids.js'
const {abs,atan2,hypot,max,min,sin,cos,tan}=Math

// `from`: [d, x] of the arch, `head` the way it faces, `half` how far to the side it still catches. `to`: the middle of the rings.
export const wing={map:'tarnholt',name:'Summit Wing',from:[120,165],head:0,half:5.4,to:[1772,72],rings:[4,10,18]}
const [d0,x0]=wing.from,[d1,x1]=wing.to,ux=sin(wing.head),ud=cos(wing.head),key='alpineworld.wing.v1',near=150
// Metres a second down through the air at a speed through it. Too slow and the wing stops carrying: a flare has its moment.
export const sink=v=>1+.0125*v*v+.5*max(0,13.5-v)**2
// The wind that blows up a steep slope carries the wing while it is near the snow.
export const updraught=(slope,high)=>3.4*clamp(slope/.33)**2*clamp(1-high/70)

export function createWing(storage,map){
  const here=map.id===wing.map
  let best=null,was=null,told=false
  try{const raw=storage.getItem(key),v=+raw;if(raw&&v>=0&&v<near)best=v}catch{}
  const w={on:false,time:0,air:0,speed:0,heading:0,bank:0,up:false,high:0,pull:0,
    stop(){w.on=false;was=null},
    // One step in the air in place of the ordinary step of the ride; false when the rider is on the snow.
    ride(r,c,u,dt,emit,free){
      if(!here)return false
      const say=(text,level,seconds)=>emit('work',{text,level,seconds})
      if(!w.on){
        const s=(r.x-x0)*ux+(r.d-d0)*ud,side=abs((r.x-x0)*ud-(r.d-d0)*ux),before=was
        was=s
        if(!free||r.crash||r.down>0)return false
        const far=hypot(r.x-x0,r.d-d0)
        if(far>150)told=false
        else if(far<100&&s<-8&&!told){told=true;say('Summit Wing · Ski under the blue arch to fly','',4)}
        if(before==null||before>=0||s<0||s-before>3||side>wing.half||r.y-r.ground>1.5)return false
        Object.assign(w,{on:true,up:false,time:0,air:0,speed:clamp(r.speed,4,16),heading:clamp(r.yaw,-.6,.6),bank:0,high:0,pull:0})
        say('Tuck dives · Brake floats · Steer','good',5)
      }
      u.jump=false;w.time+=dt
      const old=w.speed,steer=clamp(u.steer||0,-1,1)
      if(!w.up){
        // The wing fills and pulls while the skis still run; then it carries.
        w.speed+=3.2*dt;w.up=w.speed>14
      }else{
        w.pull=damp(w.pull,u.brake?1:0,4,dt)
        w.speed+=clamp((u.brake?10:u.tuck?28:18.5)-w.speed,-5,3)*(u.brake?1:.7)*dt
      }
      w.bank=damp(w.bank,steer*(w.up?.75:.15),2.6,dt)
      w.heading=clamp(w.heading+9.81*tan(w.bank)/max(9,w.speed)*dt,-1.45,1.45)
      // The mountain ends at the sides: the wing comes round by itself.
      const out=abs(r.x)-(map.wide-70)
      if(out>0)w.heading=clamp(w.heading-Math.sign(r.x)*min(1.2,out/40)*dt,-1.45,1.45)
      const x=r.x+w.speed*sin(w.heading)*dt,d=r.d+w.speed*cos(w.heading)*dt,ground=c.heightAt(x,d)
      // Height for speed: a dive buys it, the brakes give it back.
      const slope=(c.heightAt(x,d-12)-c.heightAt(x,d+12))/24
      let y=w.up?r.y+(updraught(slope,w.high)-sink(w.speed)/cos(w.bank)**1.5)*dt-(w.speed**2-old**2)/19.62:ground
      if(w.up&&(w.air+=dt)<9)y=max(y,ground+min(4,1.2*w.air))
      const fall=(r.y-y)/dt
      w.high=y-ground
      Object.assign(r,{x,d,y,ground:y,speed:w.speed,yaw:w.heading,turn:.5*steer,edge:0,skid:0,vy:0,bank:w.bank*.8,pitch:0,contact:!w.up,sit:w.up?1:0,
        jump:0,air:0,tuck:0,brake:0,length:r.length+w.speed*dt,top:max(r.top,w.speed),time:r.time+dt,switch:false})
      c.follow?.(r)
      // Into a tree, a lift tower or a roof: the wing is gone, and the ordinary ride takes the hit and the fall from here.
      if(w.up&&c.solids?.some(o=>o.kind!=='pole'&&o.kind!=='log'&&abs(o.d-d)<o.R+1&&y<=o.top&&contact(o,x,d,o.kind==='tree'?1:.5))){
        w.stop();Object.assign(r,{sit:0,bank:0,contact:false,vy:-2})
        say('The wing is caught · Keep clear of the trees','bad',4)
        return true
      }
      if(w.up&&w.high<=0||d>=c.length-20){
        const off=hypot(x-x1,d-d1),old=best;w.stop()
        // How fast the snow came up at the skis.
        const steep=(c.heightAt(x-sin(r.yaw),d-cos(r.yaw))-c.heightAt(x+sin(r.yaw),d+cos(r.yaw)))/2,hit=max(0,fall-steep*r.speed)
        Object.assign(r,{y:ground,ground,sit:0,bank:0,contact:true,land:clamp(.25+hit/8)});w.hit=hit
        const how=hit<2.6?'Soft landing':hit<5?'Down':'Hard landing'
        if(off>=near)return say(how+' · The rings are on Skylark, near the village','',4),true
        const m=+off.toFixed(1),better=old==null||m<old
        if(better){best=m;try{storage.setItem(key,String(m))}catch{}}
        say(how+' · '+(m<=wing.rings[0]?'Bullseye! ':'')+Math.round(m)+' m from the middle'+(better?' · New best':' · Best '+Math.round(old)+' m'),'good',5)
      }
      return true
    },
    hud(r){
      if(!w.on)return ''
      const gap=Math.round(hypot(r.x-x1,r.d-d1)),left=r.d<d1-20
      const side=atan2(x1-r.x,d1-r.d)-w.heading
      return 'Wing · '+Math.max(0,Math.round(w.high))+' m up · '+(left?'rings '+gap+' m'+(side<-.12?' · left':side>.12?' · right':''):'past the rings')
    },
    text:()=>here&&best!=null?'landed '+Math.round(best)+' m from the middle':'',
    marks:()=>here?[{x:x0,d:d0,name:wing.name+' · Ski under the blue arch to fly',ink:'#2389d8'},{x:x1,d:d1,name:'Landing rings',ink:'#d6202a'}]:[]
  }
  return w
}
