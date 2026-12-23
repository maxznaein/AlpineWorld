// The forks of one crown, in tree heights. The four low-cost habits are baked
// into the distant atlas by the very same generator that builds the near mesh.
const {PI,sin,cos,min,max,round}=Math
const clip=(x,a,b)=>min(b,max(a,x))
export function spruceGrowth(type,base,limit,width,reach,snow,r,limb){
  let h=base,turn=r()*2*PI
  const scar=r()*2*PI,strip=.15+.032*type
  while(h<limit){
    // Ages with little extension crowd several sprays together; the next
    // growth spurt leaves a length of visible leader, not a pile of discs.
    const step=(.036+.071*r()**1.5)*(h>.76?.77:1),n=h>.78?4:5+(r()>.36?1:0)
    turn+=2.4+(r()-.5)*1.1
    for(let j=0;j<n;j++){
      const a=turn+2*PI*j/n+(r()-.5)*.85,at=h+step*(r()-.49)*1.10
      const exposed=cos(a-scar+1.07*sin(at*12+type)),length=width*(.233*(1-at)**reach+.014)
      const stub=exposed>.52&&h>.23&&h<.68&&r()<.41
      if(stub&&r()<.56)continue // an empty fork, or a short storm-broken arm
      const extent=stub?.15+.18*r():clip(.99+.33*(r()-.5)-strip*exposed+.09*sin(at*8.4),.55,1.30)
      const load=stub?0:clip(round(snow-.83*exposed+(r()-.5)*1.92),0,3)
      const pitch=-.22+.82*at+.47*(r()-.5)-.12*load*(1-at)
      const l=min(.231,length*extent)
      limb(at,a,l,pitch,load,.81+.15*r()+.07*at,stub||at>.79)
      // A long arm can support a shorter ascending fork; the gap opposite
      // this spray is left empty rather than filled by a complete whorl.
      if(!stub&&at<.82&&r()<.52)limb(at+(.016+.024*r()),a+(.22+.49*r())*(r()<.5?-1:1),l*(.42+.26*r()),pitch+.20+.23*r(),max(0,load-1),.79,true)
    }
    h+=step
  }
  // Surviving scaffold limbs under the outer fans: they span the crown
  // around a scar, rather than leaving an entire quadrant as a bare plane.
  for(let j=0;j<8;j++){
    const a=turn+j*2.40,at=.35+.18*r(),l=width*(.171+.033*r())
    limb(at,a,l,-.04+.30*r(),clip(round(snow+.7*cos(a-scar)),0,3),.76,false)
  }
  return turn
}
// Only used in the premium colour and shadow passes. Trees keep their planted
// root; exposed leaders lean downwind and the cut-back windward side narrows.
// Cards deform from the same direction and age as crowns (no extra batches).
export const spruceProfileGLSL=`
vec2 spruceProfile(vec2 offset, float height, float t, float exposure, vec2 dir){
  float young=1.-smoothstep(3.,9.,height);
  float side=min(0.,dot(offset,dir));
  return offset*(1.-.13*young)+dir*(.057*height*t*exposure-.30*side*exposure);
}`

// The existing twig phase and individual tree seed also set the growth angle:
// a bent arm and its snow packet move together, without adding a draw/lookup.
export const spruceJointGLSL=`
  vec2 arm=transformed.xz;
  transformed.xz+=.14*joint*vec2(-arm.y,arm.x);
  transformed.y+=(.13*joint-.043*max(0.,bias))*length(arm)*lowBranch;
`
