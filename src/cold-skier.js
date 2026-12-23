// The existing local, outdoor render hook. Cosmetic state only; never stored on the
// simulated skier or shared on the wire. There is no animation loop of its own.
import {ColdBreath} from './cold-breath.js'
import {ColdClothes,snowing} from './cold-clothes.js'
import {ColdLens} from './cold-lens.js'
const motion=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)')
export function clearCold(w){
 const s=w.coldSkier;if(!s)return
 s.clothes.dispose();s.breath?.dispose();s.lens?.dispose();w.coldSkier=null
}
export function updateCold(w,r,freeze){
 if(w.coldSkier&&w.coldSkier.course!==w.c)clearCold(w)
 if(!(w.localCold??w.localAmbience)||!w.c||!w.rider||!w.scene||!w.camera||!(w.mode==='ride'||w.mode==='lift')||w.cut||w.vrView||w.renderer?.xr?.isPresenting||w.rung>2){clearCold(w);return}
 const s=w.coldSkier??={course:w.c,clothes:new ColdClothes(),time:w.time,effort:0}
 const dt=freeze?0:Math.max(0,Math.min(.20,(w.time||0)-(s.time||0)));s.time=w.time||0
 const calm=w.calm||motion?.matches
 if(!freeze)s.clothes.update(w,r,dt)
 // The board and suit can retain their static snow with reduced motion; no clouds or glass.
 if(calm||w.rung>1){s.breath?.hide();s.lens?.hide();return}
 const outside=w.mode==='ride'||w.liftRide==='drag'||w.liftRide==='chair'
 if(!outside){s.breath?.hide();s.lens?.hide();return}
 if(!freeze){
   const speed=w.mode==='ride'?Math.max(0,r.speed||0):0
   const exertion=Math.min(1,(speed/23)**2+Math.abs(r.edge||0)*.20)
   s.effort+=(exertion-s.effort)*(1-Math.exp(-dt/(exertion>s.effort?7:26)))
   ;(s.breath??=new ColdBreath(w)).update(w,r,dt,s.effort)
 }
 if(w.mode!=='ride'||w.cameraMode!=='eyes'){s.lens?.hide();return}
 if(!freeze)(s.lens??=new ColdLens(w.scene,w.c.seed)).update(w,r,dt,snowing(w))
}
