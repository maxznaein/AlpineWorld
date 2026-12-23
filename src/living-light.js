// World-space illumination only. All participating materials use the
// same broad advected mask. No decal, depth pass, snow map or draw call.
export const cloudLightGLSL=`
uniform vec4 cloudLight;
float cloudTransmission(vec2 point){
  if(cloudLight.z<.001)return 1.;
  vec2 p=(point-cloudLight.xy)*vec2(.011,.010);
  p+=vec2(.62*p.y,-.29*p.x);
  float deck=.53*sin(p.x+.64*sin(p.y))
    +.34*sin(p.y*.81-.56*p.x+1.8)+.18*sin(1.89*p.x+.83*p.y+.7);
  return 1.-cloudLight.z*smoothstep(-.16,.46,deck);
}
`

// When the local sun drops, the connected valley and range go blue
// before a small piece of the highest fitted crown finally loses light.
export const livingRangeGLSL=cloudLightGLSL+`
uniform vec4 liveRange,liveCrown;
vec3 livingRangeLight(vec3 colour,vec3 point){
  if(liveRange.w>.001){
    float late=liveRange.x;
    float above=smoothstep(liveRange.z-34.,liveRange.z+39.,point.y);
    float rim=1.-smoothstep(.13,1.,distance(point.xz,liveCrown.xz)/max(1.,liveCrown.w));
    rim*=smoothstep(liveCrown.y-58.,liveCrown.y-7.,point.y);
    vec3 cool=vec3(.69,.775,.88);
    vec3 warm=vec3(1.12,1.035,.94);
    vec3 sunset=mix(cool,warm,above*(1.-liveRange.y));
    sunset=mix(sunset,vec3(1.27,1.085,.93),rim*liveRange.y);
    colour*=mix(vec3(1.),sunset,late);
  }
  return colour*mix(1.,cloudTransmission(point.xz),.73);
}
`

// The existing directional caster tracks the local rider. Match its
// exposure to the GPU field; terrain divides it out before drawing the
// accurate individual shadow at each fragment further down the valley.
export function cloudTransmissionAt(field,x,z){
  if(field.z<.001)return 1
  const a=.011*(x-field.x),b=.010*(z-field.y),p=a+.62*b,q=b-.29*a
  const deck=.53*Math.sin(p+.64*Math.sin(q))
    +.34*Math.sin(q*.81-.56*p+1.8)+.18*Math.sin(1.89*p+.83*q+.7)
  const t=Math.max(0,Math.min(1,(deck+.16)/.62))
  return 1-field.z*t*t*(3-2*t)
}
