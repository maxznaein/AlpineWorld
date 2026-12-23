// Read the scenery's existing plan once. Wildlife is never added to the course or its collision lists.
import {random} from './trails.js'
import {hutDesigns} from './expansion-huts.js'
import {contact} from './solids.js'
import {gatherHerd} from './fauna-herd.js'

const species={Switzerland:'ibex',Canada:'goat',Japan:'deer',Scotland:'deer',Norway:'deer',Chile:'camelid',Mistwood:'deer','High Divide':'goat'}
const {abs,atan2,cos,hypot,PI,sign,sin}=Math
const away=(p,x,d,r)=>abs(p.d-d)>=r||hypot(p.x-x,p.d-d)>=r

export function animalSites(c,sections,folk=[],forestSections=[],ground=(x,z)=>c.heightAt(x,-z)){
  if(c.m.dark)return []
  const rng=random(c.seed*23+503),out=[],houses=sections.flatMap(q=>q.chalets),people=folk.filter(a=>Number.isFinite(a.x)&&Number.isFinite(a.d))
  const outside=(x,d,gap)=>abs(x-c.center(d))>c.half(d)+gap
  const actor=(kind,x,d,yaw,extra={})=>out.push({kind,x,d,yaw,phase:rng()*2*PI,side:sign(x-c.center(d))||1,...extra})
  // A wild animal's whole walk, not just its starting point, has to be on clear, walkable snow.
  function room(x,d,r,beside){
    if(!outside(x,d,r+1))return false
    for(const q of sections)if(q.d-15<d&&d<q.d+105){
      if(q.rocks.some(k=>!away(k,x,d,1.8*k.r+r))||q.chalets.some(h=>!away(h,x,d,(h.landmark?8:5)*h.scale+r)))return false
    }
    for(const q of forestSections)if(q.d-15<d&&d<q.d+105&&q.trees.some(t=>!away(t,x,d,.25*t.h*(t.width||1)+r)))return false
    if((c.trees||[]).some(t=>!away(t,x,d,(t.r||.6)+r)))return false
    if((c.solids||[]).some(o=>!away(o,x,d,o.R+r)&&contact(o,x,d,r)))return false
    return people.every(p=>p===beside||away(p,x,d,(beside ? .45 : 1.2)+r))
  }
  function pathOK(x,d,dx,dd,r,beside){
    const steps=Math.ceil(hypot(dx,dd)),grade=.87
    for(let i=0;i<=steps;i++){
      const a=x+dx*i/steps,b=d+dd*i/steps
      if(!room(a,b,r,beside)||hypot(ground(a+.5,-b)-ground(a-.5,-b),ground(a,-b-.5)-ground(a,-b+.5))>grade)return false
    }
    return true
  }

  // Rest along the balcony, not across the narrow deck or in the staircase opening.
  for(const h of [...houses.filter(h=>h.landmark),...houses.filter(h=>!h.landmark)]){
    const s=h.scale,yaw=h.yaw??.29,deck=hutDesigns[h.landmark]?.deck
    let found=false
    for(const u of [1.35,-1.35,1.6,-1.6]){
      const v=deck?deck[2]-.59:2.94,x=h.x+s*(u*cos(yaw)+v*sin(yaw)),d=h.d+s*(u*sin(yaw)-v*cos(yaw))
      if(outside(x,d,1.15)&&people.every(p=>away(p,x,d,1.05))){
        actor('dog',x,d,yaw+PI*.5,{y:h.y+s*(deck?deck[3]+.13:1.16)})
        found=true;break
      }
    }
    if(found)break
  }
  // Prop 9 is the actual patroller's rescue sled, on their right. The dog sits on their left.
  const patrol=people.find(p=>p.prop===9)
  if(patrol){
    for(const v of [0,.4,-.4]){
      const a=patrol.yaw,x=patrol.x-1.2*cos(a)+v*sin(a),d=patrol.d-1.2*sin(a)-v*cos(a)
      if(room(x,d,.65,patrol)){
        // A short out-and-back on the clear side of the sled. No extra dog or RNG draw.
        const dx=-2.1*cos(a),dd=-2.1*sin(a)
        actor('rescueDog',x,d,a,pathOK(x,d,dx,dd,.55,patrol)?{roamX:dx,roamD:dd}:{})
        break
      }
    }
  }

  const kind=species[c.m.country]||'chamois'
  const wild=(k,start,end,gap)=>{
    const slopes=k==='hare'?[]:sections.flatMap(q=>q.rocks).filter(o=>o.r>1.5&&o.d>start*c.length&&o.d<end*c.length)
    for(let j=0;j<36;j++){
      const rock=j<12&&slopes.length?slopes[Math.floor(rng()*slopes.length)]:null
      const d=rock?rock.d+(rng()-.5)*5:c.length*(start+rng()*(end-start)),s=rock?sign(rock.x-c.center(d))||1:rng()<.5?-1:1
      const x=c.center(d)+s*Math.max(c.half(d)+gap+rng()*7,rock?abs(rock.x-c.center(d))+1.8*rock.r+1.8:0),dx=s*(k==='hare'?3+rng()*4:2.5+rng()*2),dd=(rng()<.5?1:-1)*(k==='hare'?7:3)
      if(out.some(p=>!away(p,x,d,8))||!pathOK(x,d,dx,dd,k==='hare'?.6:1.2))continue
      actor(k,x,d,atan2(dx,-dd),{dx,dd});return
    }
  }
  wild(kind,.055,.22,16)
  if(rng()<.60)wild(kind,.27,.45,15)
  // Not every piste or country gets a hare; in particular the Andes do not get an Alpine hare.
  if(c.m.country!=='Chile'&&c.m.country!=='New Zealand'&&rng()<.28)wild('hare',.20,.80,4)

  // A few alternating prints appear close enough to read from the piste, without putting an animal there.
  for(const f of [.11,.54]){
    for(let attempt=0;attempt<14;attempt++){
      const d=c.length*(f+rng()*.09),s=rng()<.5?-1:1,gap=1.1+rng()*1.6,points=[]
      for(let i=0;i<14;i++){
        const b=d+i*.47,offset=gap+.14*(i%2)+.10*i,a=c.center(b)+s*(c.half(b)+offset)
        if(!room(a,b,.13))break
        const next=c.center(b+.2)+s*(c.half(b+.2)+offset+.04)
        points.push({x:a,d:b,yaw:atan2(next-a,-.2),scale:i%2?.95:1})
      }
      if(points.length>=8){const {x,d}=points[points.length>>1];out.push({kind:'tracks',x,d,points});break}
    }
  }
  gatherHerd(out,kind,pathOK)
  return out
}
