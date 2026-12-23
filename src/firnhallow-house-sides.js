// The street fronts already have porches and doorways. Around the corner,
// service doors, pantry lights and rain goods belong to individual households.
// Nothing here is an object in the simulation. Everything bakes into the
// existing close-home batch; the mobile, far and VR meshes stay as they were.
import * as T from 'three'
import {Crafted,WOOD,STONE,SNOW,METAL,GLASS} from './homestead.js'
import {random} from './trails.js'
import {touchy} from './ios.js'
const {PI,min,max}=Math,portable=touchy()
const jamb='#52483e',tin='#667077',strap='#494c48',cap='#e1e7ea'

function leaf(o,x,y,z,w,h,trim,rng){
  // Split widths on each shutter, with two iron straps and a snowy top edge.
  o.as(WOOD,jamb,x,y,z,w,h,.068)
  const split=w*(.31+.26*rng())
  o.as(WOOD,trim,x-(w-split)/2,y,z+.045,split-.016,h-.035,.029)
  o.as(WOOD,trim,x+split/2,y,z+.045,w-split-.016,h-.035,.029)
  for(const s of [-1,1])o.as(METAL,strap,x,y+s*h*.30,z+.069,w*.89,.047,.018)
}
function light(o,u,y,w,h,trim,rng,shutter){
  o.as(WOOD,jamb,u,y,.063,w+.16,h+.15,.116)
  o.made=GLASS;o.add(new T.PlaneGeometry(w-.07,h-.045),'#eef1ed',u,y,.126);o.made=0
  o.as(WOOD,trim,u,y,.149,.047,h,.038)
  o.as(WOOD,trim,u,y+h*.13,.15,w,.05,.036)
  o.as(STONE,'#8c8780',u,y-h*.5-.10,.126,w+.25,.09,.244)
  o.as(SNOW,cap,u-.038,y-h*.5-.044,.15,w*.83,.037,.16)
  if(shutter)for(const s of [-1,1])leaf(o,u+s*(w*.66+.14),y,.06,w*.34,h,trim,rng)
}
function backDoor(o,y,trim,rng){
  const width=.99,height=1.94
  o.as(WOOD,jamb,0,y+height/2,.059,width+.17,height+.13,.104)
  let x=-width/2
  for(const w0 of [.18,.21,.15,.23,.22]){
    const w=min(w0,width/2-x)
    o.as(WOOD,rng()<.45?'#73563d':'#83664b',x+w/2,y+height/2,.126,w-.015,height-.025,.035);x+=w
  }
  o.as(WOOD,trim,0,y+height-.11,.159,.91,.077,.038)
  o.as(METAL,strap,.34,y+.94,.178,.15,.079,.058)
  o.as(STONE,'#989187',0,y-.055,.17,1.17,.13,.31)
}
export function dressFirnWalls(b,{hx,hz,wallH,trim,seed,floor,k},skip=portable){
  if(skip)return
  const r=random(seed^0x7d25ac),service=r()<.65,supply=r()<.5?1:-1
  // The street already has a door and large windows. Add a little folded
  // zinc drip cap on unporched fronts, or an entry lamp under the balcony.
  if(k===0||k===2){
    const u=.08*(r()-.5)
    b.as(METAL,tin,u,2.34,hz+.19,1.49,.061,.34,0,.14)
    b.as(SNOW,cap,u-.09,2.39,hz+.18,1.16,.049,.25,0,.14)
  }else{
    const u=supply*.76
    b.as(METAL,strap,u,2.52,hz+.10,.20,.29,.14)
    b.as(GLASS,'#dacc9f',u,2.51,hz+.178,.134,.19,.04)
    b.as(METAL,strap,u,2.68,hz+.149,.24,.053,.21)
  }
  // Rear windows are already there: add the access between them, not a
  // second window in front of the glass. The step meets the actual slope.
  const back=new Crafted(),step=max(.24,floor(0,-hz-.24)+.12)
  if(service)backDoor(back,step,trim,r)
  else{
    const y=1.13+r()*.22
    back.as(WOOD,jamb,0,y,.062,1.02,.86,.118)
    leaf(back,-.238,y,.117,.45,.72,trim,r);leaf(back,.238,y,.117,.45,.72,trim,r)
    back.as(STONE,'#a9a197',0,y-.46,.138,1.15,.07,.24)
  }
  // The outer shutter of each original rear casement (local x is mirrored).
  for(const s of [-1,1])leaf(back,s*(hx*.53+.73),1.62,.08,.43,1.22,trim,r)
  b.add(back.geo(),null,0,0,-hz-.032,0,PI)

  for(const s of [-1,1]){
    const side=new Crafted(),u=(r()<.5?1:-1)*(1.64+.19*r()),w=.56+.29*r(),h=.74+.25*r()
    light(side,u,1.52+.31*r(),w,h,trim,r,s!==supply||k===1)
    if(s===supply){
      const at=-Math.sign(u)*2.38,foot=min(.35,floor(s*(hx+.16),-s*at)+.13)
      // Zinc downpipe, eccentric offset from the gutter, two fixing collars
      // and an open-ended shoe. Never projects beyond the stock foundation.
      const top=wallH+.01
      side.made=METAL
      side.bar(tin,.069,[at,top,.207],[at,top-.24,.116],.057,8)
          .bar(tin,.057,[at,top-.24,.116],[at,foot+.22,.116],.057,8)
          .bar(tin,.057,[at,foot+.22,.116],[at,foot+.11,.228],.057,8)
      for(const y of [.79,top-.59])side.as(METAL,strap,at,y,.113,.15,.054,.132)
    }else{
      // Opposite the new casement, a high vent with a drip flashing; the
      // slatted larder alternates with a narrow frosted stair light.
      const at=-u
      if(r()<.5)light(side,at,2.16,.47,.68,trim,r,false)
      else{
        side.as(WOOD,jamb,at,2.13,.082,.67,.60,.122)
        for(let j=0;j<4;j++)side.as(WOOD,trim,at,1.93+.112*j,.145,.56,.068,.099,0,-.18)
        side.as(METAL,tin,at,2.47,.145,.79,.041,.20)
      }
    }
    b.add(side.geo(),null,s*(hx+.024),0,0,0,s*PI/2)
  }
}
