import {smooth,random,clamp} from './trails.js'
const {abs,max,min,sin,cos,floor}=Math

// A staggered field is sampled in both the physics and the terrain mesh.
// Each successive row shifts by half a lane. The shallow sides stay open
// so a rider can traverse around a field to slow down and re-enter.
export function buildMoguls(length,route,seed,scale=1){
  const rng=random(seed*704+112)
  const bands=[]
  const spacing=7.45-route*.77
  const gap=4.82-route*.334
  const phase=rng()*Math.PI*2
  const height=(.59+route*.113)*scale
  for(let d=62;d<length-86;){
    const rows=11+route*2+floor(rng()*5)
    const finish=min(length-58,d+spacing*rows)
    if(finish-d>spacing*3)bands.push({start:d,finish,index:bands.length})
    d=finish+25+floor(rng()*27)
  }
  function zone(d){
    for(const band of bands){
      if(d<=band.start)return 0
      if(d<band.finish)return smooth(band.start,band.start+10,d)*(1-smooth(band.finish-10,band.finish,d))
    }
    return 0
  }
  function bump(x,d,half){
    if(abs(x)>half-1.65)return 0
    const strength=zone(d)*smooth(1.68,3.78,half-abs(x))
    if(!strength)return 0
    const row=d/spacing+.087*sin(d*.148+phase)+.115*sin(x*.46+phase)
    const mid=floor(row)
    let elevation=0
    for(let k=mid;k<=mid+1;k++){
      const side=x/gap+(k%2)*.5+.12*sin(k*2.42+phase)+.135*sin(d*.045+phase)
      const lane=Math.round(side)
      const lateral=side-lane
      const dz=(row-k)+.057*cos(lane*2.45+k*6.567)
      const amount=1+.138*cos(k*.87+lane*2.34+phase)+.067*sin(lane*6.47-k*.651)
      // A steeper downhill face, a rounded cap and a long approach trough.
      const rx=lateral*(1.78+.096*sin(lane+k*.95))
      const rz=dz*(dz>0?1.78:1.33)
      const radius=clamp(1-rx*rx-rz*rz)
      elevation+=radius*radius*(1.17-.17*radius)*amount
    }
    return strength*height*(elevation-.153)
  }
  return {bands,zone,bump,spacing,gap,height}
}
