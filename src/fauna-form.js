import {CoatBatch} from './fauna-coat.js'
const sin=Math.sin,cos=Math.cos,pi=Math.PI
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,k)=>a+(b-a)*k
const coats={
  chamois:[0x806047,0xd2b590,0x342d28],ibex:[0x89644c,0xd1b798,0x574339],
  goat:[0xd3cfc1,0xf0e9d5,0x332e29],deer:[0x996c52,0xe1c49e,0x654a39],
  camelid:[0xb07c53,0xe5d6b4,0x624f40],hare:[0xbfc1b6,0xf3eee1,0x484944],
  dog:[0x976d45,0xd9bd95,0x42382f],rescueDog:[0x92704b,0xd3b490,0x46392f]
}
const legs=[[-1,0],[1,0],[-1,1],[1,1]]
// In stance the foot moves backwards in body space by exactly the distance the
// body advances. During swing it clears the ground and catches the next step.
export function footfall(distance,cycle,offset,stance,height){
  const p=((distance/cycle+offset)%1+1)%1,q=clamp((p-stance)/(1-stance))
  return {z:cycle*(stance*.5-p+q*q*(3-2*q)),up:height*sin(pi*q),weight:q===0}
}
export class FaunaForms extends CoatBatch{
  animal({kind,x,y,z,angle=0,pose='stand',time=0,phase=0,scale=1,near=true,snow=0,travel,ground,alert,lower}){
    if(!Object.hasOwn(coats,kind)||this.mesh.count+16>this.mesh.instanceMatrix.count)return false
    const [coat,under,dark]=coats[kind],dog=kind==='dog'||kind==='rescueDog',hare=kind==='hare',camel=kind==='camelid',goat=kind==='goat',ibex=kind==='ibex'
    const small=dog||hare,walk=['walk','trot','bolt','bound'].includes(pose),sit=pose==='sit',lie=pose==='lie',greet=pose==='greet'
    const t=time+phase,travelled=Number.isFinite(travel)?travel/scale:t*(hare?2.9:dog?1.05:.83)
    const upright=hare&&!walk?1:0,raise=clamp(alert??(pose==='alert'?1:0)),graze=clamp(lower??(pose==='graze'?1-raise:0))
    const span=hare?.85:dog?.67:.74,ax=dog?.107:hare?.075:.126
    const feet=legs.map(([side,hind],i)=>{
      const foot=walk?footfall(travelled,span,(hare?(hind?.0:.46)+(side+1)*.018:(hind?.5:0)+(side+1)*.25),hare?.39:dog?.53:.63,hare?.137:dog?.085:.095):{z:0,up:0,weight:true}
      const lx=ax*side,lz=foot.z+(hare?(hind?-.17:.108):dog?(hind?sit?-.17:-.285:.255)+(lie?.14:0):hind?-.37:.316)
      const wx=x+scale*(cos(angle)*lx+sin(angle)*lz),wz=z+scale*(cos(angle)*lz-sin(angle)*lx)
      const raw=ground?.(wx,wz),floor=Number.isFinite(raw)?(raw-y)/scale:0
      return {x:lx,z:lz,floor,level:floor+foot.up,side,hind}
    })
    const fore=(feet[0].floor+feet[1].floor)/2,rear=(feet[2].floor+feet[3].floor)/2
    const az=(feet[0].z+feet[1].z)/2,bz=(feet[2].z+feet[3].z)/2,slope=clamp((fore-rear)/Math.max(.22,az-bz),-.75,.75)
    const land=u=>(fore+rear)*.5+(u-(az+bz)*.5)*slope,cycle=2*pi*travelled/span,bob=walk?(hare?.142*(.5-.5*cos(cycle)):.014*cos(2*cycle)):0
    this.at(x,y,z,angle,scale,clamp(snow),near)
    const hip=land(hare?-.19:dog?-.32:-.41)+bob+(dog?(lie?.145:sit?.20:.48):hare?.194:.81)
    const noseDown=dog&&pose==='sniff'?.5+.5*sin(5*t):0
    const shoulder=land(hare?.095:dog?.255:.29)+bob+(dog?(lie?.19:sit?.52:greet?.43:pose==='sniff'?.495:.54):hare?.222+upright*.15:.86-.11*graze)
    const hz=hare?.19+(.095*(1-upright)):dog?.415:.60+.095*graze-.04*raise
    let hy=shoulder+(dog?(lie?.11:pose==='sniff'?-.32-.045*noseDown:.255):hare?.125+upright*.05:(camel?.60:.35)-graze*(camel?1.03:.80)+.11*raise)
    const pitch=(hare?(upright?.05:-.17):dog?(pose==='sniff'?-.73:greet?.075:-.055):-.21-.75*graze+.11*raise)+.018*sin(.95*t)
    const H=(x,h,z,a,b)=>[x,hy+h*cos(pitch)+z*sin(pitch),hz+z*cos(pitch)-h*sin(pitch),a,b]
    const skull=dog?.115:hare?.075:camel?.095:.110,headLen=dog?.214:hare?.12:.25
    // When browsing uphill the snow beyond the forefeet can rise into the nose.
    // Lift only the neck/head, and only as far as needed; never pull it downhill.
    if((!small&&graze>0||pose==='sniff')&&ground){
      const nose=H(0,-.023,headLen,0,0),reach=scale*nose[2]
      const surface=ground(x+sin(angle)*reach,z+cos(angle)*reach)
      if(Number.isFinite(surface))hy+=Math.max(0,(surface+.02-y)/scale-nose[1])
    }
    const length=hare?.30:dog?.50:.69,depth=hare?.134:dog?.182:ibex?.295:.248,width=hare?.116:dog?.145:ibex?.191:.162
    const row=(u,h,rx,ry)=>[0,h,u,rx,ry]
    // A single uninterrupted hide from tail dock across loin, ribs, withers,
    // throat and cheek to nose. Rise at the hip, narrower tucked abdomen.
    const skin=[
      row(-length,hip+.035,width*.18,depth*.24),row(-length*.84,hip+.012,width*.92,depth*.91),
      row(-length*.54,hip+.016,width,depth),row(-length*.22,mix(hip,shoulder,.38)+.024,width*.84,depth*.81),
      row(length*.12,mix(hip,shoulder,.74),width*1.05,depth*1.04),
      row(length*.41,shoulder+.016,width*1.07,depth*1.04),row(length*.61,shoulder+.073,width*.86,depth*(goat?1:.80)),
      H(0,-.12,-.12,skull*.92,skull*1.2),H(0,.016,-.057,skull*1.08,skull*1.17),
      H(0,.018,headLen*.32,skull*.98,skull*.93),H(0,-.029,headLen*.78,skull*.59,skull*.52),
      H(0,-.023,headLen,skull*.43,skull*.35)]
    this.strip(skin,coat,under,0,kind==='rescueDog'?2:kind==='chamois'?3:dog?1:0)
    for(const f of feet){
      const side=f.side,hind=f.hind,base=hind?hip:shoulder,attach=hare?(hind?-.154:.105):dog?(hind?-.282:.243):hind?-.353:.287
      const lx=f.x,ey=f.level,ez=f.z,bone=base-ey
      // Stifle forward, hock back. The fore elbow stays back and the carpus
      // advances. Keep the last station on the sampled support plane.
      const kneeZ=hind?mix(attach,ez,.45)+(hare?.075:dog?.083:.105):mix(attach,ez,.44)-(hare?.025:dog?.032:.047)
      const hockZ=hind?ez-(hare?.112:dog?.070:.093):ez-.024
      const r=hare?(hind?.077:.039):dog?(hind?.088:.061):hind?.114:.078
      const kneeY=ey+bone*(hind?(sit?.53:.57):.60),hockY=ey+bone*(hare?.22:hind?.30:.24)
      const pad=hare?(hind?.090:.053):dog?.067:.058
      const toeZ=ez+pad,wx=x+scale*(cos(angle)*f.x+sin(angle)*toeZ),wz=z+scale*(-sin(angle)*f.x+cos(angle)*toeZ)
      const toeFloor=ground?.(wx,wz),toeRise=Number.isFinite(toeFloor)?(toeFloor-y)/scale-f.floor:0
      // Start the scapula/thigh inside the rib cage/hip. Its outer surface
      // emerges gradually toward the elbow, instead of laying a cap on the flank.
      const limb=[[lx*.32,base+.035,attach,r*.38,r*.57],
        [lx*.56,mix(base,kneeY,.23),mix(attach,kneeZ,.18),r*.69,r*1.06],
        [lx*.80,mix(base,kneeY,.59),mix(attach,kneeZ,.54),r*.83,r*.94],
        [lx,kneeY,kneeZ,r*.52,r*.58],
        [lx,mix(kneeY,hockY,.63),mix(kneeZ,hockZ,.63),r*.39,r*.44],
        [lx,hockY,hockZ,r*.34,r*.45],[lx,ey+.049,ez-.020,r*.30,r*.35],
        [lx,ey+.032,ez,r*.48,r*.42],[lx,ey+.025+toeRise*.59,ez+pad*.59,r*.50,r*.33],
        [lx,ey+.007+toeRise,ez+pad,r*.35,.013]]
      this.strip(limb,coat,under,small?6:4,side)
    }
    for(const side of [-1,1]){
      const x=side*skull,ear=hare?(walk?.204:.24):camel?.19:dog?.13:.155
      const tipY=dog?.015:ear+.075,tipZ=dog?-.105:hare&&walk?-.225:-.11
      this.strip([H(x*.68,.058,-.046,.026,.028),H(x,.09,-.060,skull*.38,.048),
        H(x*(dog?1.32:1.20),(tipY+.085)/2-.005,(tipZ-.05)*.5,.026,skull*.33),
        H(x*(dog?1.37:1.49),tipY,tipZ,.007,.010)],dog?dark:coat,hare?0xbe9b93:under,5)
      if(near){
        const ex=x*1.005
        this.strip([H(ex,.030,.031,.005,.006),H(ex*1.04,.033,.046,.019,.021),
          H(ex*1.02,.034,.063,.020,.017),H(ex,.037,.078,.004,.004)],0x20170e,0x160e0a,2)
      }
      if(!small&&!camel){
        const p=(a,b,c,r)=>H(side*a,b,c,r,r*.85)
        const horn=ibex?[p(.065,.09,-.038,.043),p(.086,.24,-.045,.058),p(.128,.395,-.12,.051),p(.172,.49,-.27,.046),p(.176,.46,-.43,.032),p(.166,.32,-.50,.008)]:
          kind==='deer'?[p(.067,.087,-.014,.038),p(.114,.22,-.045,.033),p(.177,.32,-.11,.031),p(.218,.43,-.25,.022),p(.237,.49,-.29,.007)]:
          goat?[p(.065,.10,-.018,.034),p(.085,.215,-.053,.031),p(.106,.322,-.107,.022),p(.12,.352,-.151,.007)]:
          [p(.063,.09,.002,.030),p(.085,.24,.007,.024),p(.102,.327,-.021,.021),p(.112,.33,-.062,.015),p(.114,.27,-.084,.005)]
        this.strip(horn,dark,dark,3)
        if(near&&kind==='deer'){
          this.strip([p(.110,.207,-.044,.026),p(.146,.266,.024,.016),p(.154,.330,.052,.005)],dark,dark,3)
          this.strip([p(.179,.332,-.123,.023),p(.212,.44,-.085,.014),p(.214,.505,-.059,.004)],dark,dark,3)
        }
      }
    }
    const wag=dog?(greet?.225:walk?.105:lie?.018:.075)*sin(t*(greet?8.5:3.1)):0
    const len=dog?.33:camel?.14:hare?.065:.104
    this.strip([[0,hip+.069,-length*.85,dog?.052:.047,.064],[wag*.36,hip+.06,-length-len*.36,dog?.06:.046,.061],
      [wag*.78,hip+(dog&&!lie?.155:.046),-length-len*.77,dog?.043:.026,.043],
      [wag,hip+(dog&&!lie?.19:.009),-length-len,.012,.011]],coat,under)
    if(goat&&near)this.strip([H(0,-.065,.077,.036,.047),H(0,-.14,.049,.046,.036),H(0,-.285,.011,.012,.009)],coat,under)
    return true
  }
}
