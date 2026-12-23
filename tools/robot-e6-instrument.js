// Browser-side QA observer, installed before app bundle. Keeps only current ten-second bucket;
// emits compact snapshots without taking screenshots or polling the GPU's error queue.
(()=>{
 const start=performance.now(),gl={},alive={},B=[8,16.67,25,33.34,50,100,250,500,1000,2000,5000,10000],clock={};let prevRAF,prevDraw,frame=-1,lastScreen='',prevDrawScreen='',hidden=0,lost=0,restores=0,holes=0,nonfinite=0,errors=0;
 const d={}; function interval(k,dt){if(!(dt>=0))return;let a=d[k]??=( {n:0,sum:0,max:0,h:Array(B.length+1).fill(0)} );a.n++;a.sum+=dt;a.max=Math.max(a.max,dt);let b=B.findIndex(x=>dt<=x);a.h[b<0?B.length:b]++}
 // WebGL object handles explicitly created/deleted by app/Three. These are not GPU byte counts.
 for(const name of ['Texture','Buffer','Framebuffer','Renderbuffer','Program','Shader','VertexArray']){
  const P=globalThis.WebGL2RenderingContext?.prototype;if(!P)continue;
  const C='create'+name,D='delete'+name,create=P[C],del=P[D];if(!create||!del)continue;
  const set=new WeakSet();gl[name]=[0,0];
  P[C]=function(...args){const o=create.apply(this,args);if(o){set.add(o);gl[name][0]++;}return o};
  P[D]=function(o,...rest){const ret=del.call(this,o,...rest);if(o&&set.delete(o))gl[name][1]++;return ret};
 }
 addEventListener('webglcontextlost',()=>{lost++},true);addEventListener('webglcontextrestored',()=>{restores++},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)hidden++});
 function sample(t){const s=window.e6State?.();if(s&&prevRAF!==undefined){const k=s.busy?'load':s.photo?'photo':s.film?'story-film':s.replay?'replay':s.freeze?'paused':s.screen||'boot';interval('raf:'+(lastScreen&&k!==lastScreen?'transition':k),t-prevRAF);lastScreen=k;
 if(s.frame!=null&&s.frame!==frame){if(prevDraw!==undefined)interval('render:'+(prevDrawScreen&&prevDrawScreen!==k?'transition':k),t-prevDraw);prevDraw=t;prevDrawScreen=k;frame=s.frame;}
 if(s.screen==='ride'&&!s.busy&&s.r&&!s.r.ended){if(!s.r.finite)nonfinite++;if(s.r.floorDelta<-.25)holes++;}
 }
 prevRAF=t;requestAnimationFrame(sample)}
 requestAnimationFrame(sample);
 setInterval(()=>{if(window.e6Heartbeat&&window.e6State){const s=window.e6State();void window.e6Heartbeat({browserMs:Math.round(performance.now()),frame:s.frame,screen:s.screen,busy:s.busy,lost:s.lost,fatal:s.fatal,renderTier:s.renderTier,draws:s.draws,textures:s.textures,geometries:s.geometries,jsUsed:performance.memory?.usedJSHeapSize,r:s.r&&{d:s.r.d,time:s.r.time}}).catch(()=>{})}},10000);
 window.e6Drain=()=>{const stats={...d};for(const k in d)delete d[k];const now=performance.now();const out={browserMs:Math.round(now),timeOrigin:performance.timeOrigin,frameBinUpperMs:B,intervals:stats,
 glCreatesDeletes:structuredClone(gl),lost,restores,hidden,nonfinite,holes,state:window.e6State?.(),jsUsed:performance.memory?.usedJSHeapSize,jsTotal:performance.memory?.totalJSHeapSize};
 return out};
})();
