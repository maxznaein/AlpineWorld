"""Local-only, real-time Firnhallow entry profiling. See README-E3-BROWSER.md."""
import argparse, pathlib, functools, os, json, subprocess, threading, http.server, statistics, time
from playwright.sync_api import sync_playwright
arg=argparse.ArgumentParser();arg.add_argument('root',type=pathlib.Path);arg.add_argument('tag');arg.add_argument('out',type=pathlib.Path);arg.add_argument('--repeat',type=int,default=2);arg.add_argument('--device',choices=['desktop','phone','both'],default='both');arg.add_argument('--from-run',type=int,default=1);arg.add_argument('--hardware-gpu',action='store_true',help='Use visible Chromium and its system GPU (no SwiftShader or --no-sandbox). A clearly software/masked renderer fails before timing.');args=arg.parse_args()
root=args.root.resolve();out=args.out.resolve();out.mkdir(parents=True,exist_ok=True)
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root);css='\n'.join((root/'src'/(s+'.css')).read_text() for s in ['style','phone','resort'])
html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/game.js"></script>').encode()
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path not in ['/','/game.js']:return super().do_GET()
  body=html if self.path=='/' else js;self.send_response(200);self.send_header('Content-Type','text/html' if self.path=='/' else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'public')));threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}/'
observe=r"""()=>{const g=testGame,w=g.world,r=w.renderer,gl=r.getContext(),loader=document.querySelector('#loading'),now=()=>performance.now(),loading=()=>!loader.classList.contains('faded'),text=()=>loading()?loader.querySelector('p').textContent:'On snow',round=x=>Math.round(x*10)/10;
const clock={start:null,phases:[],frames:[],tasks:[],done:false,visibleAt:null,glAt:null,rideDrawAt:null,cardGoneAt:null,readyAt:null,followRafAt:null,submittedFrames:[],screenshot:false};window.entryBench=clock;
const long=new PerformanceObserver(l=>{for(const t of l.getEntries())clock.tasks.push({at:t.startTime,ms:t.duration})});long.observe({type:'longtask'});
const phase=()=>{if(clock.start===null||clock.done)return;let name=text();if(name!==clock.phases.at(-1)?.name)clock.phases.push({name,at:round(now()-clock.start)})};new MutationObserver(phase).observe(loader,{subtree:true,attributes:true,childList:true,characterData:true});
let armed=false,priorRaf=null,markPrevious=null,lastDraw=null,fence=null,post=0;
function tick(t){if(clock.done)return;requestAnimationFrame(tick);let stamp=now();
 if(!armed){priorRaf=t;return}
 const ms=round(t-priorRaf);clock.frames.push({at:round(t-clock.start),gap:ms,phaseAtCallback:text()});priorRaf=t;phase();
 const isRide=g.ready&&g.screen==='ride'&&g.course?.map?.id==='firnhallow';
 if(isRide && clock.readyAt===null)clock.readyAt=round(stamp-clock.start);
 if(isRide && !loading() && Number(getComputedStyle(loader).opacity)<.01 && clock.cardGoneAt===null)clock.cardGoneAt=round(stamp-clock.start);
 if(isRide && lastDraw!==null && r.info.render.frame!==lastDraw && clock.rideDrawAt===null){
  clock.rideDrawAt=round(stamp-clock.start);clock.renderInfo={frame:r.info.render.frame,calls:r.info.render.calls,triangles:r.info.render.triangles};
  if(gl.fenceSync){fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush()}
 }
 if(clock.rideDrawAt!==null){
  if(++post>=2 && clock.followRafAt===null)clock.followRafAt=round(stamp-clock.start);
  if(fence){let result=gl.clientWaitSync(fence,0,0);if(result===gl.ALREADY_SIGNALED||result===gl.CONDITION_SATISFIED){clock.glAt=round(stamp-clock.start);gl.deleteSync(fence);fence=null}else if(result===gl.WAIT_FAILED){clock.fenceFailed=true;gl.deleteSync(fence);fence=null}}
 }
 if(isRide && clock.cardGoneAt!==null && clock.followRafAt!==null && !fence){clock.visibleAt=round(stamp-clock.start);clock.done=true;clock.end=stamp}
 lastDraw=r.info.render.frame
}
requestAnimationFrame(tick);
document.addEventListener('click',e=>{if(armed||!e.target.closest('[data-do="open:firnhallow"]'))return;clock.start=now();clock.priorRaf=priorRaf===null?null:round(priorRaf-clock.start);lastDraw=r.info.render.frame;armed=true;clock.phases.push({name:'Input / preparation',at:0})},{capture:true});
return {renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),ver:gl.getParameter(gl.VERSION),devicePixelRatio};}"""
def check_run(pw,device,i):
 mobile=device=='phone';w,h=(390,844) if mobile else (1024,640);q='high' if mobile else 'ultra';name=f'{args.tag}-{device}-{i}';dest=out/(name+'.json');r={'name':name,'quality':q,'touch':mobile,'viewport':[w,h],'pageErrors':[],'externalBlocked':[],'consoleErrors':[],'errorsHTTP':[]}
 def write():dest.write_text(json.dumps(r,indent=2)+'\n')
 def log(s):print(time.strftime('%H:%M:%S'),name,s,flush=True)
 r['rendererMode']='headed-system' if args.hardware_gpu else 'headless-swiftshader'
 if args.hardware_gpu:
  b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],headless=False,chromium_sandbox=True,args=['--disable-background-networking'])
 else:
  b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 try:
  c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=mobile,service_workers='block');c.route('**/*',lambda tx:tx.continue_() if tx.request.url.startswith((url,'data:','blob:')) else (r['externalBlocked'].append(tx.request.url.split('?')[0]),tx.abort())[1]);c.add_init_script("localStorage.setItem('aw2.settings',JSON.stringify({quality:%s,auto:false,boardhelp:true,sound:false}));localStorage.setItem('aw2.player',JSON.stringify({board:false}))"%json.dumps(q));p=c.new_page();p.set_default_timeout(150000)
  p.on('pageerror',lambda e:r['pageErrors'].append(str(e)));p.on('console',lambda m:r['consoleErrors'].append(m.text[:250]) if m.type=='error' else None);p.on('response',lambda resp:r['errorsHTTP'].append([resp.status,resp.url.split('/')[-1]]) if resp.status>=400 else None)
  def click(key):
   el=p.locator('[data-do="'+key+'"]:visible').first
   (el.tap if mobile else el.click)(timeout=160000)
  log('boot');p.goto(url,wait_until='domcontentloaded',timeout=200000);p.wait_for_function('()=>window.testGame?.ready&&testGame.world?.rider&&testGame.screen==="menu"',polling=500,timeout=200000);p.locator('#tab-2').click()
  if p.locator('[data-do="free-open"]:visible').count():click('free-open')
  r['gpu']=p.evaluate(observe)
  if args.hardware_gpu:
   r['gpu']['unmasked']=p.evaluate("!!testGame.world.renderer.getContext().getExtension('WEBGL_debug_renderer_info')")
   nameGL=r['gpu']['renderer'].casefold()
   if not r['gpu']['unmasked'] or any(x in nameGL for x in ['swiftshader','llvmpipe','softpipe','lavapipe','software raster','software renderer','microsoft basic render','gdi generic','warp rasterizer','apple software renderer']):
    raise RuntimeError('Hardware run not claimed: software or masked renderer: '+r['gpu']['renderer'])
  log('clicking real resort entry');click('open:firnhallow');log('clicked')
  p.wait_for_function('()=>window.entryBench.done',polling=500,timeout=230000)
  raw=p.evaluate('''()=>{const c=entryBench;return {...c,tasks:c.tasks.filter(t=>t.at<c.end&&t.at+t.ms>c.start).map(t=>({at:Math.round((t.at-c.start)*10)/10,ms:t.ms}))}}''');r['timing']=raw
  game=p.evaluate('''()=>{const g=testGame,w=g.world;return {quality:w.quality,touch:navigator.maxTouchPoints>0,id:g.course.map.id,lifts:g.course.map.lifts.map(l=>l.id||l.name),trialIDs:g.trials.sites.map(s=>s.id),draws:w.renderer.info.render.calls,state:g.screen,inputReady:g.ready,canvas:[w.renderer.domElement.width,w.renderer.domElement.height]}}''');r['game']=game;assert game['id']=='firnhallow' and game['inputReady'] and game['quality']==q and game['touch']==mobile and len(game['trialIDs'])==10 and len(game['lifts'])==5
  gaps=[f['gap'] for f in raw['frames'] if f['gap']>=0];r['summary']={'inputToStateMs':raw['readyAt'],'inputToRideDrawMs':raw['rideDrawAt'],'inputToGpuFenceObservedMs':raw['glAt'],'inputToVisibleOpportunityMs':raw['visibleAt'],'maxRafGapMs':max(gaps),'gapsOver50':sum(g>50 for g in gaps),'rafSamples':len(gaps),'longTasks':len(raw['tasks']),'maxTaskMs':max([x['ms'] for x in raw['tasks']] or [0])};write();log(r['summary'])
  if i==1:
   # Post-timing: make no changes to the actual rider/camera or scene. The same
   # gate sensor and journey factory used by boarding each receive a parked
   # probe rider at the five authored lower stations; inspect the first pose.
   r['gateChecks']=p.evaluate('''()=>{const g=testGame,w=g.world;return w.lift.all.map(l=>{const [d,x]=l.board,y=g.course.heightAt(x,d),probe={...g.r,d,x,y,ground:y,contact:true,crash:null,down:0,speed:0},n=w.lift.near(probe),t=w.lift.trip(l,probe),pose=t.lowerAt(w.time+w.lift.ahead);return {id:l.id,name:l.name,kind:l.kind,ready:n?.ready===true&&n.lift.id===l.id,tripKind:t.kind,finite:[pose.x,pose.d,pose.y].every(Number.isFinite)}})}''')
   assert len(r['gateChecks'])==5 and all(c['ready'] and c['kind']==c['tripKind'] and c['finite'] for c in r['gateChecks'])
   r['physicalPoles']=p.evaluate('''()=>{const g=testGame,sc=g.world.scene.getObjectByName('Firnhallow field trials');return {poles:sc?.children.filter(x=>x.isGroup).length,registered:g.trials.sites.map(s=>g.trials.siteById(s.id)?.id)}}''')
   assert r['physicalPoles']['poles']==10 and r['physicalPoles']['registered']==game['trialIDs']
   p.screenshot(path=str(out/(name+'-summit.jpg')),type='jpeg',quality=87,timeout=180000);log('summit captured')
   click('phone');click('phone:app:map');mp=p.locator('[data-ride-nav]');mp.wait_for();r['mapPins']=mp.locator('[data-trial-sign]').count();assert r['mapPins']==10;click('trial-map');modal=p.locator('.trial-map-modal');modal.wait_for();names=p.evaluate('testGame.trials.sites.map(s=>s.name)');assert all(str(n).lower() in modal.inner_text().lower() for n in names);r['guideNames']=names;p.screenshot(path=str(out/(name+'-guide.jpg')),type='jpeg',quality=86,timeout=180000);log('guide and pins confirmed')
  r['passed']=not r['pageErrors'] and not r['externalBlocked'] and not any('shader' in x.lower() for x in r['consoleErrors']);write();assert r['passed'];log('finished')
 except Exception as e:
  r['failed']=str(e)
  try:r['text']=p.locator('body').inner_text(timeout=5000)[-850:]
  except Exception:pass
  write();log('ERROR '+str(e));raise
 finally:b.close()
try:
 with sync_playwright() as pw:
  for i in range(args.from_run,args.from_run+args.repeat):
   for dev in (['desktop','phone'] if args.device=='both' else [args.device]):check_run(pw,dev,i)
finally:srv.shutdown();srv.server_close()
