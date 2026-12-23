import * as T from 'three'
import {Parts} from './mesh.js'
import {Crafted,WOOD,STONE,METAL,SNOW,GLASS} from './homestead.js'
import {glazing,refugePlaque,snowLoad,wornPanel} from './winter-buildings.js'

const crust='#e6eef3',steel='#293744',silvery='#82959b'
const {hypot,atan2,sin,cos}=Math

// Extents in local x/z, a conservative roof height and the parts that touch
// the terrain. Fronts point along +z in model space (turned toward the piste).
// A separate distance target gives each run its own landmark location.
export const hutDesigns={
  ildervale:{
    hx:4.36,z0:-3.45,z1:4.43,h:6.95,door:-1.84,floor:.29,foot:'#50605a',base:[3.76,2.81,2.83],deck:[3.68,2.67,4.22,.57],
    piers:[[-2.83,-2.27],[2.83,-2.27],[-2.83,2.10],[2.83,2.10],[-2.95,3.61],[2.95,3.61]],
    sites:[[93,1],[139,-1],[197,1],[251,-1],[309,1],[365,-1],[427,1],[111,1],[153,-1],[201,1],[245,-1],[292,1]]
  },
  sereclast:{
    hx:4.83,z0:-3.36,z1:4.76,h:5.35,door:0,floor:.28,foot:'#745140',base:[4.17,2.96,2.8],deck:[4.46,2.68,4.64,.76],
    piers:[[-3.15,-2.40],[3.15,-2.40],[-3.15,2.20],[3.15,2.20],[-3.75,4.14],[0,4.14],[3.75,4.14]],
    sites:[[97,-1],[151,1],[207,-1],[267,1],[321,-1],[381,1],[441,-1],[133,-1],[171,1],[216,-1],[253,1],[300,-1]]
  },
  vambril:{
    hx:4.3,z0:-3.6,z1:4.4,h:7.15,door:-.35,floor:.30,foot:'#4a535b',base:[3.38,2.80,2.80],deck:[3.89,2.53,4.26,2.83],
    piers:[[-2.5,-2.3],[2.5,-2.3],[-2.5,1.9],[2.5,1.9]],
    sites:[[101,-1],[159,1],[213,-1],[276,1],[330,1],[391,-1],[449,1]]
  },
  thimbrake:{
    hx:4.65,z0:-3.95,z1:4.65,h:7.35,door:-2.49,floor:.30,foot:'#625c51',base:[3.64,3.08,3.10],deck:[4.02,2.83,4.61,.52],
    piers:[[-2.7,-2.4],[2.7,-2.4],[-2.7,2.2],[2.7,2.2],[-2.95,4.01],[2.95,4.01]],
    sites:[[113,1],[171,-1],[229,1],[282,-1],[341,1],[403,-1],[462,-1]]
  },
  purliven:{
    hx:5.3,z0:-3.75,z1:5.42,h:5.65,door:-1.98,floor:.30,foot:'#81715e',base:[4.54,3.24,3.17],deck:[5.02,2.73,5.36,.97],
    piers:[[-3.3,-2.6],[3.3,-2.6],[-3.3,2.1],[3.3,2.1],[-3.7,4.7,.85],[0,4.7,.85],[3.7,4.7,.85]],
    sites:[[125,-1],[181,-1],[241,1],[301,1],[354,-1],[414,1],[474,-1]]
  },
  isvel:{
    hx:3.76,z0:-3.04,z1:3.32,h:5.61,door:-1.38,floor:.30,foot:'#54727c',base:[2.94,2.65,2.62],deck:[0,2.62,3.30,.52],
    piers:[[-2.3,-2.1],[2.3,-2.1],[-2.3,2.16],[2.3,2.16]],
    sites:[[138,-1],[186,1],[224,-1],[289,1],[329,-1],[389,1],[445,-1],[132,1],[168,-1],[213,1],[253,-1],[304,1]]
  },
  karnvoss:{
    hx:4.35,z0:-3.62,z1:4.26,h:5.60,door:-2.34,floor:.30,foot:'#46393b',base:[3.65,2.80,2.85],deck:[3.86,2.62,4.23,.54],
    piers:[[-2.9,-2.25],[2.9,-2.25],[-2.9,2.24],[2.9,2.24],[-3.1,3.83],[3.1,3.83]],
    sites:[[157,1],[207,-1],[251,1],[305,-1],[358,1],[431,-1],[493,1],[141,-1],[172,1],[216,-1],[260,1],[300,-1]]
  }
}

// A roof slab spanning two y/x points, extruded along the ridge. Surface
// battens/raised seams and caps give even the roof a silhouette up close.
function roof(b,x0,y0,x1,y1,z,depth,colour,cap,seam,lines=0){
  const x=(x0+x1)/2,y=(y0+y1)/2,dy=y1-y0,dx=x1-x0,a=atan2(dy,dx),span=hypot(dx,dy)
  b.block(colour,x,y,z,span,.20,depth,0,0,0,a)
  // Close by it lies as thick as it did all winter, level with the old top at the ridge.
  if(cap)snowLoad(b,cap,x,y+(b.table?.25:.19),z,span*.99,b.table?.38:.22,depth-.12,a,depth)
  for(let i=0;i<lines;i++){
    const zz=z+(i/(lines-1)-.5)*(depth-.24)
    b.block(seam,x,y+(cap?.32:.13),zz,span-.10,.05,.047,0,0,0,a)
  }
}
function gable(b,w,eave,ridge,z,depth,colour,lit=false){
  const outline=new T.Shape()
  outline.moveTo(-w,eave);outline.lineTo(w,eave);outline.lineTo(0,ridge);outline.lineTo(-w,eave)
  const g=new T.ExtrudeGeometry(outline,{depth,bevelEnabled:false}).translate(0,0,-depth/2)
  b.add(g,colour,0,0,z)
  if(lit){
    const paint=g.attributes.color,pos=g.attributes.position
    const warm=new T.Color('#c6975d'),sky=new T.Color('#9eb9c4'),base=new T.Color(colour),c=base.clone()
    for(let j=0;j<pos.count;j++){
      const t=(pos.getY(j)-eave)/(ridge-eave),side=Math.abs(pos.getX(j))/w
      c.copy(base).lerp(sky,t*.42).lerp(warm,(1-t)*(.62-side*.29))
      paint.setXYZ(j,c.r,c.g,c.b)
    }
  }
}

// Mullions stand out from recessed prismatic blue/amber glass. The caulk
// gaps, frames, sill and angled reflection are separate baked geometry.
function curtain(b,x,y,z,w,h,columns,frame,glint,yaw=0){
  const row=new b.constructor(b.table,b.panel),cell=w/columns
  row.block('#20303a',0,0,-.09,w+.13,h+.12,.26)
  for(let j=0;j<columns;j++){
    const u=-w/2+(j+.5)*cell
    glazing(row,u,0,.086,cell-.085,h-.1,0,(j+columns)%3!==0,j)
    if(j%3===0)row.add(new T.PlaneGeometry(cell-.12,.033).rotateZ(-.17),glint,u,.23*h,.095)
  }
  for(let j=0;j<=columns;j++)row.block(frame,-w/2+j*cell,0,.14,.078,h+.10,.11)
  row.block(frame,0,h/2,.14,w+.15,.10,.12).block(frame,0,-h/2,.14,w+.21,.12,.18)
    .block(frame,0,h*.06,.13,w+.06,.068,.09)
  b.add(row.geo(),null,x,y,z,0,yaw)
}
function rail(b,x0,z0,x1,z1,y,colour,fill,n=6){
  const d=hypot(x1-x0,z1-z0),a=atan2(z0-z1,x1-x0),x=(x0+x1)/2,z=(z0+z1)/2
  b.block(colour,x,y+.99,z,d,.10,.12,0,0,a)
    .block(colour,x,y+.20,z,d,.055,.07,0,0,a)
  if(fill)b.block(fill,x,y+.58,z,d-.13,.58,.042,0,0,a)
  for(let i=0;i<=n;i++){
    const f=i/n
    b.block(colour,x0+(x1-x0)*f,y+.54,z0+(z1-z0)*f,.10,1.02,.10)
  }
}
function balcony(b,half,z0,z1,y,wood,trim,panes=null){
  b.block(trim,0,y-.14,(z0+z1)/2,2*half,.34,z1-z0)
  const n=Math.ceil((z1-z0)/.29)
  for(let i=0;i<n;i++)b.block(i%3?wood:trim,0,y+.05,z0+(z1-z0)*(i+.5)/n,2*half-.09,.075,(z1-z0)/n-.018)
  rail(b,-half,z0,-half,z1,y,trim,panes,3)
  rail(b,half,z0,half,z1,y,trim,panes,3)
  rail(b,-half,z1,half,z1,y,trim,panes,9)
}
function door(b,x,y,z,w,h,wood,trim){
  b.block(trim,x,y,z,w+.18,h+.13,.18).block(wood,x,y,z+.10,w,h,.075)
    .block('#efc981',x+w*.29,y-.12,z+.157,.055,.13,.055)
}

// Vambril: zinc-roofed stone refuge with a high, braced lookout. The upper
// floor reads as a single ribbon of glazing wrapping the corner.
function vambril(b){
  const stone='#505c64',bond='#606f77',ridge='#36454e',amber='#de7538'
  b.block(stone,0,1.50,0,6.66,2.42,5.48)
    .block(steel,0,.41,0,6.79,.3,5.60)
    .block(bond,0,2.73,0,6.84,.23,5.64)
    .block(ridge,0,3.99,0,6.51,2.43,5.42)
  for(let i=0;i<6;i++){
    const y=.66+i*.33
    for(let k=0;k<4;k++)wornPanel(b,(i+k)%2?stone:bond,(k-1.5)*1.62,y,2.751,1.56,.28,.075,i+k)
    b.block(bond,0,y,-2.76,6.53,.065,.065)
  }
  door(b,-.35,1.41,2.82,1.09,1.94,'#694e3b',steel)
  curtain(b,0,3.91,2.75,6.27,1.51,7,steel,'#b4c9cc')
  curtain(b,3.29,3.9,0,5.02,1.52,5,steel,'#a9bec3',Math.PI/2)
  curtain(b,-3.29,3.9,0,4.54,1.49,4,steel,'#a9bec3',-Math.PI/2)
  balcony(b,3.84,2.53,4.22,2.89,'#716959',steel)
  for(const x of [-3.02,0,3.02])b.bar(steel,.079,[x,1.29,2.76],[x,2.70,4.12],.079,5)
  roof(b,-3.91,5.08,3.93,6.02,0,6.78,'#4a5f68','#dae4e8','#78929a',9)
  b.block(steel,2.48,5.98,-1.65,.43,1.50,.47).block(steel,2.48,6.74,-1.65,.66,.12,.64)
    .block(amber,2.66,1.67,2.84,1.11,.34,.08)
  for(const x of [-2.84,2.84])b.block(amber,x,2.95,4.23,.25,.14,.045)
  refugePlaque(b,2.66,1.67,2.878,'#446b77',1)
}

// Thimbrake: a true steep timber A-frame, glass up into the gable, and a
// sheltered porch on its own lean-to roof, with wooden balustrades.
function thimbrake(b){
  const bark='#5c3729',cedar='#9a5b38',oak='#a9754b',green='#36554b',trim='#432f29'
  b.block(bark,0,1.74,0,7.20,2.88,6.08).block(trim,0,.4,0,7.3,.24,6.2)
  for(let k=0;k<12;k++)wornPanel(b,k%3?cedar:oak,0,.47+.22*k,0,7.25,.186,6.14,k)
  gable(b,3.58,3.12,6.92,-3.02,.25,bark)
  gable(b,3.58,3.12,6.92,3.02,.25,trim)
  // A real triangular fanlight, not a rectangle tucked under the eaves.
  gable(b,2.78,3.65,6.49,3.18,.11,'#53778a',true)
  for(const x of [-1.37,0,1.37]){
    const h=2.77*(1-Math.abs(x)/2.77)
    b.block(trim,x,3.64+h/2,3.27,.091,h,.12)
  }
  b.block('#adc4bc',0,3.81,3.26,4.9,.055,.034)
  curtain(b,0,2.43,3.13,6.54,1.39,6,trim,'#b4d4c8')
  curtain(b,3.64,2.02,.02,3.7,1.36,3,trim,'#b4d4c8',Math.PI/2)
  door(b,-2.49,1.40,3.24,1.02,1.89,oak,trim)
  roof(b,-4.31,2.82,0,7.01,0,7.76,green,crust,'#9eafb0',0)
  roof(b,0,7.01,4.31,2.82,0,7.76,green,crust,'#9eafb0',0)
  b.add(new T.CylinderGeometry(.074,.074,7.6,8).rotateX(Math.PI/2),crust,0,7.18,0)
  // The full gable remains in sight above a narrow, low timber canopy.
  b.block(green,0,2.76,3.95,7.65,.21,1.20,0,.18)
  const canopy=new b.constructor(b.table,b.panel)
  snowLoad(canopy,crust,0,0,0,7.67,.14,1.19,0,1)
  b.add(canopy.geo(),null,0,2.92,3.95,.18)
  refugePlaque(b,-1.12,1.47,3.136,'#527468',2)
  balcony(b,3.96,2.83,4.54,.54,oak,trim)
  for(const x of [-3.65,3.65]){
    b.block(cedar,x,1.69,4.40,.19,2.28,.18)
      .bar(cedar,.071,[x,1.96,4.40],[x*.82,2.73,4.40],.071,5)
  }
  b.block(oak,-2.47,.35,4.58,1.33,.22,.11)
}

// Purliven: broad modern solar lodge, glazed right around the lounge,
// a tipped butterfly roof and a terrace overlooking the rollers.
function purliven(b){
  const caramel='#b86b42',ochre='#dda46d',aubergine='#412f46',copper='#966b62',dark='#394955'
  wornPanel(b,caramel,0,1.09,-.07,8.8,1.45,6.10)
  b.block(dark,0,.41,-.07,9.04,.23,6.29)
    .block(ochre,0,1.87,-.07,9.12,.17,6.32)
    .block(aubergine,0,2.90,-.08,8.68,1.94,6.10)
  curtain(b,0,2.89,3.00,8.81,1.92,9,dark,'#b5d4d3')
  curtain(b,4.42,2.88,0,5.72,1.89,6,dark,'#b5d4d3',Math.PI/2)
  curtain(b,-4.42,2.88,1.09,3.67,1.89,4,dark,'#b5d4d3',-Math.PI/2)
  door(b,-1.98,1.21,3.03,1.68,1.38,copper,dark)
  refugePlaque(b,-.49,1.53,3.016,'#986f5a',3)
  for(let i=0;i<9;i++)b.block(i%3?ochre:caramel,-3.82+i*.94,1.04,-3.20,.052,1.35,.083)
  roof(b,-5.08,4.69,.21,3.87,-.07,7.28,aubergine,'#d9e4eb',silvery,7)
  roof(b,.07,3.94,5.10,5.31,-.07,7.02,aubergine,'#d9e4eb',silvery,7)
  // The pitched skylight sits between the two wings.
  b.block(dark,.30,4.26,-.15,.66,.58,5.9).block('#547384',.30,4.57,-.15,.54,.10,5.78)
  balcony(b,4.97,2.73,5.31,1.00,ochre,copper,'#a3b4ab')
  for(const x of [-3.08,3.08]){
    b.block(dark,x,1.30,4.05,1.35,.17,.43)
      .block(ochre,x,1.44,4.16,1.34,.12,.33)
      .block(copper,x,1.14,4.07,.11,.30,.34)
  }
}

// Isvel: a low, raised field laboratory. Two tilted blue zinc roof
// panels meet at a glass ridge. An insulated wind-lock shelters the door.
function isvel(b){
  const zinc='#417389',trim='#263e4b',timber='#65717b',blue='#6aa4b4',gray='#a1babf'
  b.block(trim,0,.48,0,5.98,.34,5.43).block(blue,0,1.83,0,5.84,2.62,5.34)
    .block(timber,0,.50,2.97,4.62,.24,.70)
  for(let j=0;j<6;j++)wornPanel(b,j%3?blue:gray,0,.74+j*.36,0,5.91,.25,5.38,j)
  curtain(b,.84,2.10,2.71,3.68,1.20,4,trim,gray)
  curtain(b,2.96,2.14,.12,3.97,1.16,5,trim,gray,Math.PI/2)
  b.block(trim,-1.47,1.62,2.80,1.89,2.16,.32)
  door(b,-1.38,1.51,2.99,.99,1.75,zinc,trim)
  roof(b,-3.54,3.19,-.21,4.44,0,6.02,zinc,crust,gray,7)
  roof(b,.21,4.44,3.54,3.19,0,6.02,zinc,crust,gray,7)
  b.block('#739dad',0,4.37,0,.44,.18,5.62).block(trim,0,4.50,0,.47,.06,5.66)
  for(const x of [-2.51,2.51])b.bar(trim,.077,[x,1.55,-2.73],[-x,.38,-2.73],.077,5)
  b.block(gray,2.14,4.67,-1.81,.23,1.44,.27)
  refugePlaque(b,-.32,1.56,2.76,zinc,1)
}

// Karnvoss: low dark basalt masonry, a sheltered amber gallery, and thick
// rusted standing-seam roof, sunk into a stone porch facing the bowl.
function karnvoss(b){
  const basalt='#3d353a',joint='#684e48',copper='#a55d40',trim='#3f2727',amber='#c5834b'
  b.block(basalt,0,1.76,0,7.28,2.62,5.68).block(joint,0,.46,0,7.42,.21,5.77)
  for(let j=0;j<7;j++)for(let k=0;k<5;k++)
    wornPanel(b,(j*7+k*5)%7<3?joint:basalt,(k-2)*1.43+((j%2)-.5)*.19,.68+j*.34,2.859,1.31,.27,.084,k+j)
  door(b,-2.34,1.39,2.92,1.10,1.82,amber,trim)
  curtain(b,.73,1.93,2.91,4.26,1.24,5,trim,'#d0a475')
  curtain(b,3.68,1.95,0,3.84,1.18,4,trim,'#d0a475',Math.PI/2)
  gable(b,3.65,3.03,4.47,-2.87,.23,basalt)
  gable(b,3.65,3.03,4.47,2.87,.23,basalt)
  roof(b,-4.19,2.94,0,4.63,0,6.86,copper,'#dadee4',trim,9)
  roof(b,0,4.63,4.19,2.94,0,6.86,copper,null,trim,9)
  balcony(b,3.83,2.62,4.20,.49,joint,trim)
  for(const x of [-3.4,3.4])b.block(basalt,x,1.40,3.80,.29,1.86,.30)
  b.block(basalt,-2.53,4.40,-1.91,.69,2.10,.71)
    .block(copper,-2.53,5.45,-1.91,.84,.13,.87)
  refugePlaque(b,-.91,1.48,2.94,copper,3)
}

// Ildervale: a silver-board warming house, sharply pitched lichen-metal
// roof, round south window, and a little timber vestibule under deep snow.
function ildervale(b){
  const lime='#b6bdb0',board='#ced2bc',green='#35544e',ink='#354841',oak='#8e6950',lamp='#e2ad60'
  b.block(ink,0,.41,0,7.43,.28,5.6).block(lime,0,1.74,0,7.36,2.61,5.54)
  for(let n=0;n<15;n++){
    const x=(n-7)*.47;wornPanel(b,n%3?lime:board,x,1.83,2.79,.458,2.45,.087,n)
    b.block(n%3?board:ink,x,1.64,-2.80,.033,2.33,.055)
  }
  gable(b,3.69,3.05,6.26,2.77,.16,green)
  gable(b,3.69,3.05,6.26,-2.77,.16,ink)
  b.add(new T.CircleGeometry(.67,28),ink,0,4.64,2.882)
    .add(new T.CircleGeometry(.49,28),'#86aab0',0,4.64,2.901)
    .block(green,0,4.64,2.932,.093,1.05,.092).block(green,0,4.64,2.932,1.05,.093,.092)
  curtain(b,1.48,2.01,2.87,3.12,1.10,4,green,'#e4e6d3')
  curtain(b,3.70,1.89,.24,3.03,1.14,4,green,'#e4e6d3',Math.PI/2)
  door(b,-1.84,1.36,2.86,1.09,1.86,oak,ink)
  roof(b,-4.25,2.71,-.19,6.58,0,6.66,green,'#f0f4e9','#8dafa4',6)
  roof(b,-.21,6.58,4.18,2.84,0,6.66,green,'#f0f4e9','#8dafa4',6)
  b.block(ink,2.24,4.86,-1.30,.39,2.10,.53).block(lime,2.24,5.93,-1.30,.56,.16,.67)
  b.block(green,-1.69,2.55,3.57,2.88,.22,1.49,0,.22)
  snowLoad(b,'#eef3ef',-1.69,2.73,3.57,2.89,.14,1.49,0,1)
  balcony(b,3.62,2.70,4.17,.57,oak,green)
  for(const x of [-3.04,-.43])b.block(ink,x,1.62,3.97,.16,2.11,.18)
  b.block(lamp,-.52,1.97,2.919,.18,.30,.07)
  refugePlaque(b,-.56,1.55,2.922,'#578171',4)
}

// Sereclast: warm rammed sandstone, inset arch, deep shaded vigas, and a
// stepped, mostly bare roof. Snow remains on the cold north-facing scupper.
function sereclast(b){
  const sand='#ae6545',light='#d09b66',mark='#8b5039',shade='#563c36',copper='#aa5940'
  b.block(sand,0,1.60,0,8.27,2.69,5.73).block(mark,0,.43,0,8.42,.28,5.89)
  for(let i=0;i<8;i++){
    const y=.7+i*.29
    for(let j=0;j<4;j++)wornPanel(b,(i+j)%4?light:sand,(j-1.5)*2.05,y,2.875,2.015,.245,.10,i*4+j)
    for(const x of [-4.16,4.16])b.block(i%3?light:sand,x,y,0,.092,.23,5.72)
  }
  b.block(mark,0,3.02,0,8.50,.32,5.96).block(light,0,3.19,0,8.54,.11,6.02)
  b.block(sand,-.34,3.69,-.84,5.8,1.16,3.65).block(mark,-.34,4.31,-.84,5.96,.15,3.79)
  b.block(mark,-3.78,3.61,-1.53,.86,1.08,1.74).block(light,-3.78,4.19,-1.53,1.02,.11,1.82)
  b.block(copper,2.6,4.39,-1.69,.41,1.19,.55).block(shade,2.6,5.02,-1.69,.50,.11,.63)
  snowLoad(b,'#eae9df',-.66,4.42,-1.68,4.14,.12,1.63,0,1)
  b.block(shade,0,1.32,2.958,1.29,1.83,.13).add(new T.CircleGeometry(.645,26),shade,0,2.221,3.035)
  const rim=new T.RingGeometry(.65,.83,28,1,0,Math.PI)
  b.add(rim,'#ddab76',0,2.17,3.095).block(mark,-.76,1.42,3.05,.20,1.50,.12).block(mark,.76,1.42,3.05,.20,1.50,.12)
  for(const x of [-2.78,2.78])curtain(b,x,1.93,2.94,1.70,.89,3,shade,'#d3c3ad')
  for(let i=0;i<9;i++)b.block(shade,(i-4)*.91,2.90,3.52,.155,.19,1.45)
  b.block('#a46048',0,3.06,3.63,8.55,.12,1.98,0,.11)
  for(const x of [-4.02,4.02])b.block(shade,x,1.93,4.48,.25,2.44,.24)
  b.block(mark,0,.66,3.61,8.80,.29,1.91).block(light,0,.48,4.59,3.03,.21,.23)
  refugePlaque(b,1.35,1.57,2.994,'#ac6948',5)
}

const styles={ildervale,sereclast,vambril,thimbrake,purliven,isvel,karnvoss},baked=new Map()
export function hutGeometry(id){
  if(!baked.has(id)){
    const b=new Parts()
    styles[id](b)
    baked.set(id,b.geo())
  }
  return baked.get(id).clone()
}

// What each colour is made of, for the version seen from a few metres off.
const finishes={
  ildervale:[WOOD,{'#b6bdb0':WOOD,'#ced2bc':WOOD,'#35544e':METAL,'#354841':WOOD,'#8e6950':WOOD,'#86aab0':GLASS,'#50605a':STONE,'#f0f4e9':SNOW,'#eef3ef':SNOW}],
  sereclast:[STONE,{'#ae6545':STONE,'#d09b66':STONE,'#8b5039':STONE,'#563c36':WOOD,'#745140':STONE,'#aa5940':METAL,'#eae9df':SNOW}],
  vambril:[STONE,{'#505c64':STONE,'#606f77':STONE,'#694e3b':WOOD,'#716959':WOOD,'#36454e':METAL,'#4a5f68':METAL,'#78929a':METAL,[steel]:METAL,'#4a535b':STONE,'#6d7478':STONE}],
  thimbrake:[WOOD,{'#5c3729':WOOD,'#9a5b38':WOOD,'#a9754b':WOOD,'#432f29':WOOD,'#36554b':WOOD,'#53778a':GLASS,[crust]:SNOW,'#625c51':STONE,'#6d7478':STONE}],
  purliven:[WOOD,{'#b86b42':WOOD,'#dda46d':WOOD,'#966b62':WOOD,'#412f46':METAL,'#394955':METAL,[silvery]:METAL,'#a3b4ab':METAL,'#547384':GLASS,'#81715e':STONE,'#6d7478':STONE}],
  isvel:[METAL,{'#417389':METAL,'#263e4b':METAL,'#65717b':WOOD,'#6aa4b4':METAL,'#a1babf':METAL,'#739dad':GLASS,[crust]:SNOW,'#54727c':STONE,'#6d7478':STONE}],
  karnvoss:[STONE,{'#3d353a':STONE,'#684e48':STONE,'#a55d40':METAL,'#3f2727':METAL,'#c5834b':WOOD,'#dadee4':SNOW,'#46393b':STONE,'#6d7478':STONE}]
}
export function landmarkGeometry(h,close=false){
  const s=hutDesigns[h.landmark],[panel,table]=finishes[h.landmark],house=close?new Crafted(table,panel):new Parts()
  if(close)styles[h.landmark](house)
  else house.add(hutGeometry(h.landmark),null)
  // Real foundations reach the sampled snow directly below each pier.
  // Colour caps create a visible edge between the pedestal and the wall.
  for(const [x,z,y,top=s.floor+.1] of h.piers){
    const bottom=y-.30
    house.block(s.foot,x,(top+bottom)/2,z,.70,top-bottom,.72)
      .block('#6d7478',x,top-.08,z,.83,.16,.84)
  }
  return house.geo()
}
export function drawLandmark(b,h){
  b.add(landmarkGeometry(h).scale(h.scale,h.scale,h.scale),null,h.x,h.y,-h.d,0,h.yaw)
}
