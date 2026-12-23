// QA only. Appended to the in-memory, real main entry. No simulated ticks, RAF replacement or GPU readbacks.
window.e6State=()=>{
 const w=world,r=rider,g=w?.renderer,i=g?.info, c=course,ro=roam?.on, fh=!!document.querySelector('#loading:not(.faded) [data-do=reload]'), h=r&&screen==='ride'?c?.heightAt(r.x,r.d):null;
 return {screen,busy,hidden:document.hidden,fatal:fh,lost:!!graphics.lost,quality:prefs.quality,rung:w?.rung,renderTier:w?.quality,
 mountain:c?.mountain,courseId:c?.m?.id,route:c?.route,mode:c?.mode,open:!!c?.open,roam:!!ro,weather:c?.m?.weather,day:player?.day,freeze:!!freeze,film:!!film?.on,photo:!!studioPhoto,replay:!!replay?.active,
 camera:w?.camera?.position?.toArray(),r:r?{d:r.d,x:r.x,y:r.y,v:r.speed,time:r.time,ended:!!r.ended,finite:[r.d,r.x,r.y,r.speed,r.yaw].every(Number.isFinite),floorDelta:Number.isFinite(h)?r.y-h:null}:null,
 frame:i?.render.frame,draws:i?.render.calls,triangles:i?.render.triangles,textures:i?.memory.textures,geometries:i?.memory.geometries,programs:i?.programs?.length,dimensions:g?[g.domElement.width,g.domElement.height]:null}
};
