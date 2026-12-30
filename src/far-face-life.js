import {skyHour} from './day.js'
// The far face's own weather: the sun's hour on it and the pulse of blown snow.
export function faceWeather(out,c,clock,light,quiet){
  if(quiet||c.m.weather===5||c.m.dark||c.m.weather===3)return out.set(-1,0,0,0)
  const seed=(c.seed??c.m.seed)>>>0,period=257+seed%107,first=30+seed%77
  const age=(clock-first)%period
  const hour=skyHour(c)
  const morning=light?light.morning:(hour===0||hour==null&&c.m.weather===4?1:0)
  const amber=light?light.late:(hour===4||hour==null&&c.m.weather===2?.35+.65*Math.min(clock/320,1):0)
  return out.set(c.m.snow>=12&&clock>=first&&age<22?age/22:-1,morning,amber,1)
}

// Shared by the far sky and its two distant rings only. No on-piste fragment
// uses these uniforms; no particle, terrain pass or near-camera fog volume.
export const faceAir=/* glsl */`
uniform vec4 faceWeather;
float crestPulse(float az,float clock){
  float beat=.5+.33*sin(clock*.077+az*4.1)+.17*sin(clock*.117-az*7.3);
  return mix(1.,.46+2.15*smoothstep(.48,.86,beat),faceWeather.w);
}
`
