// World-space footfall anchors for the small existing station doorway.
// The painter and the automatic walk share this, so feet land on the actual
// top of the rendered stair, not on a line interpolated over the risers.
export const stairWidth=2.18
export const stairDepth=.23
export function gondolaStairs(course,line,station){
  const u=3,l0=6.2,lEnd=l0+2*stairDepth
  const cross=l=>{
    const p=line.at(station.s+station.dir*u,l)
    return {...p,u,l,y:course.heightAt(p.x,p.d)}
  }
  const lip={...cross(6.02),y:station.y+.045}
  // The tread at 6.545 m is still on the level pad even where the terrain
  // becomes a steep bank beyond the foot of the stairs.
  const snow=cross(lEnd+.015),rise=(lip.y-snow.y)/3
  const treads=[{...cross(lEnd-stairDepth/2),y:snow.y+rise},
    {...cross(l0+stairDepth/2),y:snow.y+rise*2}]
  const at=(u,l)=>{const p=line.at(station.s+station.dir*u,l);return course.heightAt(p.x,p.d)}
  const base=Math.min(snow.y,...[-1,0,1].map(s=>at(u+s*stairWidth/2,lEnd)))-.10
  return {snow,treads,lip,base,l0,lEnd}
}
