import * as T from 'three'
import {liftVolumes} from './film-clearance.js'
import {liveDayLight} from './day.js'
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),rad=Math.PI/180

// Keep the lens on the near side of each solid, not only above the snow at the endpoint.
// Rounded collider bounds are deliberately conservative at chalet and lift-station corners.
export function clearPhotoPath(c,start,end,extra=[]){
  const dx=end.x-start.x,dy=end.y-start.y,dz=end.z-start.z,dist=Math.hypot(dx,dy,dz)
  if(!c?.heightAt||!dist)return {...start}
  const parts=Math.max(1,Math.ceil(dist/.26)),lo=Math.min(-start.z,-end.z),hi=Math.max(-start.z,-end.z)
  const near=[]
  for(const solids of [c.solids?.view||c.trees||[],extra]){
    const reach=solids.reach||15;let l=0,h=solids.length
    while(l<h){const mid=(l+h)>>1;if(solids[mid].d<lo-reach-1)l=mid+1;else h=mid}
    for(let j=l;j<solids.length&&solids[j].d<=hi+reach+1;j++){
      const o=solids[j],pad=(o.r||.5)+.32
      if(o.x>=Math.min(start.x,end.x)-pad&&o.x<=Math.max(start.x,end.x)+pad)near.push(o)
    }
  }
  const relevant=near.map(o=>({...o,r:(o.r||.5)+.32,top:o.top??(c.heightAt(o.x,o.d)+(o.h||6)+.4)}))
  const floor=p=>c.heightAt(p.x,-p.z)+.38
  const inside=(p,o)=>p.y<=o.top&&p.y>=(o.bottom??-Infinity)&&Math.hypot(p.x-o.x,-p.z-o.d)<o.r
  // A first-person start may already be inside a cabin. Allow moving *out* of it.
  const occupied=new Set(relevant.filter(o=>inside(start,o)))
  let good={...start},lastClear=start.y-floor(start)
  for(let i=1;i<=parts;i++){
    const k=i/parts,p={x:start.x+k*dx,y:start.y+k*dy,z:start.z+k*dz}
    const clearance=p.y-floor(p)
    if(clearance<0&&(lastClear>=0||clearance<=lastClear))break
    lastClear=clearance
    let blocked=false
    for(const o of relevant){if(!inside(p,o))occupied.delete(o);else if(!occupied.has(o)){blocked=true;break}}
    if(blocked)break
    good=p
  }
  return good
}
export function focusBlur(metres,focus,strength){return clamp(Math.abs(metres-focus)/Math.max(metres,.1),0,1)*strength}
// WebGL2 hardware depth from the actual geometry. A foreground silhouette does not smear
// across a distant sample: blur near that depth discontinuity rejects unrelated nearer taps.
function makeLens(){
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:true})
  target.texture.colorSpace=T.SRGBColorSpace
  target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
  const u={tex:{value:target.texture},depth:{value:target.depthTexture},pixel:{value:new T.Vector2()},focus:{value:5},amount:{value:0},nf:{value:new T.Vector2()}}
  const mat=new T.ShaderMaterial({uniforms:u,depthWrite:false,depthTest:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`varying vec2 v;uniform sampler2D tex,depth;uniform vec2 pixel,nf;uniform float focus,amount;
    float eye(vec2 p){return nf.x*nf.y/(nf.y-texture2D(depth,p).r*(nf.y-nf.x));}
    void main(){float z=eye(v),r=clamp(abs(z-focus)/max(z,.1),0.,1.)*amount;
    vec3 col=texture2D(tex,v).rgb;float w=1.;
    for(int i=0;i<16;i++){float f=float(i)+.5,a=f*2.399963;vec2 p=clamp(v+pixel*r*sqrt(f/16.)*vec2(cos(a),sin(a)),0.,1.);
      float z1=eye(p),k=smoothstep(.82,1.,z1/max(.01,z));col+=k*texture2D(tex,p).rgb;w+=k;}
    gl_FragColor=vec4(col/w,1.);
    #include <colorspace_fragment>
    }`})
  const geo=new T.PlaneGeometry(2,2),plane=new T.Mesh(geo,mat),scene=new T.Scene(),cam=new T.Camera(),size=new T.Vector2()
  scene.add(plane);plane.frustumCulled=false
  return {render(w,c,focus,amount){
    const r=w.renderer,prior=r.getRenderTarget();r.getDrawingBufferSize(size);target.setSize(size.x,size.y)
    u.pixel.value.set(1/size.x,1/size.y);u.nf.value.set(c.near,c.far);u.amount.value=amount;u.focus.value=focus
    try{r.setRenderTarget(target);r.render(w.scene,c);r.setRenderTarget(prior);r.render(scene,cam)}finally{r.setRenderTarget(prior)}
  },dispose(){target.dispose();mat.dispose();geo.dispose()}}
}
// Relight only for the shutter. The genuine run clock, weather and snowpack are never changed.
export function underPhotoLight(w,hour,draw){
  if(hour==='original'||!w.sky?.sun)return draw()
  const sky=w.sky,s=sky.sun,fill=sky.dayFill,u=sky.material.uniforms
  const m=w.c.m,light=liveDayLight({...m,weather:m.weather===5?0:m.weather},w.c.day,60,Number(hour)-4*60/1320).set
  const restore=[]
  function set(obj,key,val){
    const old=obj[key]
    if(old?.copy){const saved=old.clone();restore.push(()=>old.copy(saved));old.copy(val)}
    else{restore.push(()=>{obj[key]=old});obj[key]=val}
  }
  const sun=new T.Vector3(Math.sin(light[8]*rad),Math.tan(light[9]*rad),-Math.cos(light[8]*rad)).normalize(),col=i=>new T.Color(light[i])
  try{
    set(s,'color',col(5));set(s,'intensity',light[11]);set(fill,'color',col(3));set(fill,'groundColor',col(4));set(fill,'intensity',light[10])
    set(s,'position',s.target.position.clone().addScaledVector(sun,44))
    for(const [key,id] of [['topCol',0],['horizon',1],['glowCol',5],['sunCol',7]])if(u[key])set(u[key],'value',col(id).convertLinearToSRGB())
    if(u.sunDir)set(u.sunDir,'value',sun)
    if(w.scene.fog)set(w.scene.fog,'color',col(2))
    return draw()
  }finally{for(const undo of restore.reverse())undo()}
}
export function photoStudio(world,finish){
  const doc=document,prior=doc.activeElement,box=doc.createElement('dialog'),base=world.camera.clone(),cam=base.clone(),src=world.renderer.domElement
  const val=k=>Number(box.querySelector('[name="'+k+'"]').value)
  const range=(id,label,min,max,step,value,aria=label)=>'<label>'+label+'<input name="'+id+'" aria-label="'+aria+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>'
  const loc=base.position,subject=world.rider?.root?.position||loc,focus=Math.round(clamp(loc.distanceTo(subject),1,80))
  box.className='ps-studio';box.setAttribute('aria-label','Mountain photo studio')
  box.innerHTML='<section class="photo-tools"><header><div><small>ALPINEWORLD / FIELD CAMERA</small><strong>Photo studio</strong></div><button data-ps="close" aria-label="Close photo mode">Close</button></header><div class="ps-grid">'+
    range('zoom','Zoom',.65,4,.05,1,'Photo zoom')+range('blur','Depth blur',0,14,.5,0)+range('focus','Focus · metres',1,80,.5,focus,'Focus distance')+
    '<label>Time of day<select aria-label="Time of day" name="light"><option value="original">As skied</option><option value="0">First light</option><option value="2">Midday</option><option value="4">Golden hour</option></select></label>'+
    '</div><details><summary>Move the camera</summary><div class="ps-grid">'+range('side','Sideways',-16,16,.2,0)+range('forward','Dolly',-16,16,.2,0)+range('lift','Height',-5,14,.2,0)+range('pan','Pan',-160,160,1,0)+range('tilt','Tilt',-55,55,1,0)+'</div></details>'+
    '<footer><span>Drag the view to pan. Tap the clean view to restore controls. Save PNG also keeps a private album copy.</span><button data-ps="hide">Hide controls</button><a download="AlpineWorld.png" href="#">Save PNG</a></footer><span role="status" class="ps-note"></span></section>'
  const a=box.querySelector('a'),light=box.querySelector('[name=light]'),panel=box.querySelector('.photo-tools')
  let lens,closed=false,drag=null
  const forward=base.getWorldDirection(new T.Vector3()).setY(0).normalize(),right=forward.clone().cross(new T.Vector3(0,1,0)).normalize(),q0=new T.Euler().setFromQuaternion(base.quaternion,'YXZ')
  function draw(){
    if(closed||world.renderer.getContext().isContextLost())return
    const dst=loc.clone().addScaledVector(right,val('side')).addScaledVector(forward,val('forward'));dst.y+=val('lift')
    const volumes=liftVolumes(world),goal=clearPhotoPath(world.c,loc,dst,volumes)
    const p=clearPhotoPath(world.c,cam.position,goal,volumes)
    cam.position.set(p.x,p.y,p.z);cam.rotation.set(clamp(q0.x+val('tilt')*rad,-1.55,1.55),q0.y+val('pan')*rad,q0.z,'YXZ')
    cam.zoom=base.zoom*val('zoom');cam.aspect=world.camera.aspect;cam.updateProjectionMatrix()
    const eyes=world.rider?.eyes,showFace=eyes&&loc.distanceTo(cam.position)>1.45
    if(showFace)world.rider.firstPerson(false)
    try{underPhotoLight(world,light.value,()=>{const blur=val('blur');if(blur)(lens??=makeLens()).render(world,cam,val('focus'),blur);else world.renderer.render(world.scene,cam)})}
    finally{if(showFace)world.rider.firstPerson(true)}
  }
  function hidden(on){panel.hidden=on;if(on)box.focus();else box.querySelector('[data-ps=hide]').focus({preventScroll:true})}
  function close(){
    if(closed)return;closed=true;window.removeEventListener('keydown',key,true);src.removeEventListener('webglcontextlost',close)
    box.close?.();box.remove();doc.body.classList.remove('composing-photo');lens?.dispose()
    if(!world.renderer.getContext().isContextLost()){world.renderer.render(world.scene,world.camera)}
    finish();if(prior?.isConnected)prior.focus({preventScroll:true})
  }
  function key(e){
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return}
    if(e.code==='KeyH'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();e.stopImmediatePropagation();hidden(!panel.hidden);return}
    if(e.target===box&&panel.hidden&&['Space','Enter'].includes(e.code)){e.preventDefault();e.stopImmediatePropagation();hidden(false)}
    // Native range/select/button handling remains available. Stop underlying skier shortcuts.
    else if(!e.ctrlKey&&!e.metaKey&&!e.altKey)e.stopPropagation()
  }
  box.oncancel=e=>{e.preventDefault();close()}
  box.oninput=draw
  box.querySelector('[data-ps=close]').onclick=close;box.querySelector('[data-ps=hide]').onclick=()=>hidden(true)
  a.onclick=e=>{try{draw();const image=src.toDataURL('image/png');a.href=image
    doc.dispatchEvent(new CustomEvent('alpineworld:photo-saved',{detail:{image,mountain:world.c.m.id,mountainName:world.c.m.name,course:world.c.name,at:Date.now()}}))
  }catch(err){e.preventDefault();box.querySelector('.ps-note').textContent='Could not save this picture. Try again.'}}
  box.onpointerdown=e=>{if(e.target!==box||!e.isPrimary)return;box.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,pan:val('pan'),tilt:val('tilt'),moved:false}}
  box.onpointermove=e=>{if(drag?.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!drag.moved&&Math.hypot(dx,dy)<4)return;drag.moved=true
    box.querySelector('[name=pan]').value=drag.pan-dx*.23;box.querySelector('[name=tilt]').value=drag.tilt+dy*.20;draw()}
  box.onpointerup=e=>{if(drag?.id===e.pointerId&&!drag.moved&&panel.hidden)hidden(false);drag=null}
  box.onpointercancel=()=>{drag=null}
  box.tabIndex=-1;doc.body.append(box);doc.body.classList.add('composing-photo')
  if(box.showModal)box.showModal();else box.open=true
  window.addEventListener('keydown',key,true);src.addEventListener('webglcontextlost',close);box.querySelector('[data-ps=close]').focus()
  try{draw()}catch(e){close();throw e}
  return {close,draw}
}
