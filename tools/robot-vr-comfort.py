"""D7: local player-facing VR settings and non-VR regression. No network outside loopback.
Usage: CHROMIUM=/path/chromium python tools/robot-vr-comfort.py ROOT before|after desktop|phone OUTPUT
A local dummy save is created in an isolated Chromium profile. Uses the existing robot observer and
the original index, styles and assets, not the single-file shipping exporter. No headset simulated
unless --synthetic is explicitly used; screenshots from that route are labelled accordingly.
Requires Python Playwright, the project dev dependencies and a locally installed Chromium.
"""
import argparse, functools, http.server, json, os, pathlib, subprocess, threading
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('root',type=pathlib.Path);ap.add_argument('stage',choices=['before','after']);ap.add_argument('device',choices=['desktop','phone']);ap.add_argument('out',type=pathlib.Path);ap.add_argument('--synthetic', action='store_true');a=ap.parse_args()
root=a.root.resolve();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
mode=a.stage;mobile=a.device=='phone';w,h=(390,844) if mobile else (1366,768);quality='high' if mobile else 'ultra';tag='-'.join([mode,a.device]+(['synthetic-xr'] if a.synthetic else []))
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root)
styles='\n'.join((root/'src'/(s+'.css')).read_text() for s in ['style','phone','resort'])
html=(root/'index.html').read_text().replace('/* STYLES */',styles).replace('<script>/* GAME */</script>','<script src="/local-test.js"></script>').encode()
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path in ['/','/local-test.js']:
   doc=self.path=='/';data=html if doc else js;self.send_response(200);self.send_header('Content-Type','text/html' if doc else 'application/javascript');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
  else:super().do_GET()
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'public')));threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)+'/'
report={'stage':mode,'device':a.device,'viewport':[w,h],'quality':quality,'synthetic':a.synthetic,'pageErrors':[],'shaderErrors':[],'checks':[]}
def ok(cond,title):
 if not cond:raise AssertionError(title)
 print(title,flush=True);report['checks'].append(title)
def snap(name):p.screenshot(path=str(out/(tag+'-'+name+'.jpg')),type='jpeg',quality=90,timeout=60000)
def btn(key):return p.locator('[data-do="'+key+'"]:visible').first
def act(key):
 el=btn(key);el.scroll_into_view_if_needed();(el.tap if mobile else el.click)()
def boot():
 p.goto(url,wait_until='domcontentloaded');p.wait_for_function("window.testGame?.ready && testGame.world?.rider && testGame.screen==='menu'",timeout=120000,polling=200)
def field(k):return p.locator('[data-vr-key="'+k+'"]').first
def ride():
 p.locator('#tab-2').click()
 if btn('free-open').count():act('free-open')
 act('start');p.wait_for_function("testGame.ready && testGame.screen==='ride' && testGame.controls",timeout=120000,polling=150)
 p.evaluate("()=>{let t=performance.now();for(let i=0;i<7;i++)testGame.frame(t+i*16.7)}")
 ok(p.evaluate("testGame.world.cameraMode==='eyes'"),'Normal first-person helmet camera is still active')
 ok(p.evaluate("testGame.world.renderer.info.render.calls>0 && testGame.world.renderer.info.render.triangles>0"),'Real skier and piste rendered through normal game')
 snap('helmet-ride')
def test():
 boot(); ok(p.evaluate('testGame.world.quality')==quality,'Requested quality applied')
 report['nativeXR']=p.evaluate("async()=>({api:!!navigator.xr,immersive:await navigator.xr?.isSessionSupported?.('immersive-vr')??false,testAPI:!!navigator.xr?.test})")
 if a.synthetic:return synthetic_test()
 ok(not report['nativeXR']['immersive'],'Headless browser reports no immersive VR headset')
 ok(p.locator('#vr-entry:visible').count()==0,'No unsupported native Enter VR button offered')
 act('options')
 p.wait_for_function("!document.querySelector('#toast.visible')",timeout=25000,polling=100)
 if mode=='before':
  ok(btn('vr-comfort').count()==0,'D6 has no settings page for VR comfort')
  p.locator('[data-do="cam:eyes"]').scroll_into_view_if_needed();snap('settings');act('close')
 else:
  ok(btn('vr-comfort').count()==1,'D7 comfort setup reachable from Settings without headset')
  btn('vr-comfort').scroll_into_view_if_needed();snap('settings');act('vr-comfort')
  box=p.locator('.d7-vr');ok(box.is_visible(),'VR setup panel visible')
  helptext=box.inner_text();report['setupText']=helptext
  ok('unavailable' in box.locator('[data-vr-support]').inner_text().lower() and 'screen' in box.locator('[data-vr-support]').inner_text().lower(),'Unavailable headset fallback explains continued screen play')
  box.locator('summary').focus();p.keyboard.press('Enter')
  ok(box.locator('details').evaluate('e=>e.open') and 'grip' in box.locator('details').inner_text().lower(),'Keyboard opens instructions including seated recenter')
  p.keyboard.press('Enter')
  closeButtons=box.locator('[data-do="close"]');closeButtons.last.focus();p.keyboard.press('Tab')
  ok(closeButtons.first.evaluate('e=>document.activeElement===e'),'Tab at last button wraps to dialog start')
  p.keyboard.press('Shift+Tab')
  ok(closeButtons.last.evaluate('e=>document.activeElement===e'),'Shift+Tab at dialog start returns to last button')
  box.locator('[data-vr-support]').evaluate("e=>e.scrollIntoView({block:'start'})")
  ok(p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'No page-width overflow')
  ok(field('seated').input_value()=='standing','Standing is the unchanged default')
  ok(field('seatedHeight').is_disabled(),'Seat height is inactive while standing')
  snap('setup-standing')
  normalSave=p.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.includes('vr-comfort')))")
  original={k:field(k).input_value() for k in ['seated','seatedHeight','vignette','snapDegrees','pace']}
  chosen={'seated':'seated','seatedHeight':'1.4','vignette':'light','snapDegrees':'15','pace':'relaxed'}
  for k,v in chosen.items():
   sel=field(k);vals=sel.locator('option').evaluate_all("es=>es.map(e=>e.value)")
   if k in ['seatedHeight','snapDegrees']:v=next(x for x in vals if float(x)==float(v));chosen[k]=v
   sel.select_option(v);ok(field(k).input_value()==v,'Preference set: '+k+'='+v)
  ok(not field('seatedHeight').is_disabled(),'Seat height enabled for seated view')
  ok(p.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.includes('vr-comfort')))")==normalSave,'Changing VR setup did not write other preferences or player saves')
  report['saved']=p.evaluate("JSON.parse(localStorage.getItem('aw2.vr-comfort.v1'))")
  ok(bool(report['saved']),'VR profile stored locally in its own key')
  field('seated').evaluate("e=>e.scrollIntoView({block:'center'})");snap('setup-seated')
  if mobile:field('pace').evaluate("e=>e.scrollIntoView({block:'center'})");snap('setup-motion')
  act('close');ok(btn('vr-comfort').count()==1,'Back returns to Settings');ok(btn('vr-comfort').evaluate('e=>document.activeElement===e'),'Focus returns to Settings VR entry');act('close')
  boot();act('options');act('vr-comfort')
  ok(all(field(k).input_value()==v for k,v in chosen.items()),'All five chosen settings survived a reload')
  act('vr-defaults')
  ok(all(field(k).input_value()==v for k,v in original.items()),'Restore defaults resets only the VR profile')
  act('close');act('close')
 ride()
# Only our test browser injects this minimum device boundary: the production game, its
# Three WebXRManager, per-eye viewports, tracked head matrices, WebGL and physics still run.
# Not a real HMD driver/compositor, physical controller, framerate or comfort measurement.
VIRTUAL = r"""
(()=>{
  Object.defineProperty(window,'XRWebGLBinding',{value:undefined,configurable:true});
  Object.defineProperty(WebGL2RenderingContext.prototype,'makeXRCompatible',{value:async()=>{},configurable:true});
  class Layer {
    constructor(s,gl){this.framebuffer=null;this.framebufferWidth=800;this.framebufferHeight=400;this.fixedFoveation=0;this.ignoreDepthValues=true}
    getViewport(v){return {x:v.eye==='left'?0:400,y:0,width:400,height:400}}
  }
  Object.defineProperty(window,'XRWebGLLayer',{value:Layer,configurable:true});
  const control=window.qaxr={requests:0,count:0,t:100,head:{x:0,y:1.2,z:0},track:true,yaw:0};
  const pad=handedness=>({handedness,gamepad:{axes:[0,0,0,0],buttons:Array.from({length:6},()=>({value:0,pressed:false}))}});
  class Session extends EventTarget{
    constructor(){super();this.visibilityState='visible';this.inputSources=[pad('left'),pad('right')];this.environmentBlendMode='opaque';this.renderState={};this.ref=new EventTarget()}
    updateRenderState(state){Object.assign(this.renderState,state)}
    requestReferenceSpace(type){this.refType=type;return Promise.resolve(this.ref)}
    requestAnimationFrame(fn){this.cb=fn;return ++control.count}
    cancelAnimationFrame(){this.cb=null}
    async end(){this.cb=null;this.dispatchEvent(new Event('end'))}
  }
  const api={isSessionSupported:async mode=>mode==='immersive-vr',requestSession:async(mode,options)=>{control.requests++;return control.s=new Session()}};
  Object.defineProperty(navigator,'xr',{value:api,configurable:true});
  control.step=(ms=16.67)=>{
    const {s,head:h,yaw:y}=control,t=Math.sin(y),c=Math.cos(y),near=s.renderState.depthNear||.08,far=s.renderState.depthFar||560;
    const transform=offset=>({position:{x:h.x+c*offset,y:h.y,z:h.z-t*offset},orientation:{x:0,y:Math.sin(y/2),z:0,w:Math.cos(y/2)},matrix:new Float32Array([c,0,-t,0,0,1,0,0,t,0,c,0,h.x+c*offset,h.y,h.z-t*offset,1])});
    const project=new Float32Array([1,0,0,0,0,1,0,0,0,0,-(far+near)/(far-near),-1,0,0,-2*far*near/(far-near),0]);
    const pose=control.track?{transform:transform(0),views:['left','right'].map((eye,i)=>({eye,transform:transform(i?.032:-.032),projectionMatrix:project}))}:null;
    const frame={session:s,getViewerPose:()=>pose};control.t+=ms;if(s.cb)s.cb(control.t,frame);return !!s.cb
  };
})();
"""
def synthetic_test():
 # Use a physical-screen button to configure and enter the actual Suncrest practice.
 ok(p.locator('#vr-entry:visible').count()==1,'Synthetic runtime advertises VR support to game')
 if mode=='after':
  act('options');act('vr-comfort')
  for k,v in [('seated','seated'),('seatedHeight','1.4'),('vignette','strong'),('snapDegrees','15'),('pace','relaxed')]:
   if k=='seatedHeight':v=next(x for x in field(k).locator('option').evaluate_all('es=>es.map(e=>e.value)') if float(x)==1.4)
   field(k).select_option(v)
  act('close');act('close')
  # Observer normally pauses the desktop loop for deterministic screenshots; sync entry eligibility once.
  p.evaluate('testGame.vr.sync()')
 old=p.evaluate("()=>({camera:testGame.world.cameraMode,rung:testGame.world.rung,other:Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.includes('vr-comfort')))})")
 ok(p.evaluate('qaxr.requests')==0,'Checking support and preflight did not request a VR session')
 p.locator('#vr-entry').click();p.wait_for_function("testGame.vr.status==='playing'",timeout=120000,polling=100)
 p.evaluate('qaxr.step()')
 ok(p.evaluate('testGame.vr.run.paused && testGame.world.renderer.xr.isPresenting && testGame.world.renderer.xr.getCamera().cameras.length===2'),'Real Three XR manager renders both synthetic eyes and practice starts paused')
 ok(p.evaluate('qaxr.requests===1 && qaxr.s.refType==="local"'),'Exactly one session requested and local tracking space selected')
 run=p.evaluate('testGame.vr.run');report['initialRide']=run
 ok(run['seated']==(mode=='after'),'Session uses configured posture')
 if mode=='after':
  ok(abs(run['height']-1.4)<.001 and run['edgeLevel']=='strong' and run['snapDegrees']==15 and run['pace']=='relaxed','Saved height, motion edges, snap and pace applied to actual practice')
  ok(run['calibrations']==1,'First tracked pose calibrated once at entry')
 # Capture canvas only, not a purported headset view. Use the actual default drawing buffer
 # in a synthetic side-by-side viewport. No conceptual or manually drawn screenshot.
 import base64
 data=p.evaluate("()=>{qaxr.step();return testGame.world.renderer.domElement.toDataURL('image/png').split(',')[1]}")
 (out/(tag+'-suncrest-eyes.png')).write_bytes(base64.b64decode(data))
 p.evaluate("qaxr.s.inputSources[1].gamepad.buttons[4].pressed=true;qaxr.step();qaxr.s.inputSources[1].gamepad.buttons[4].pressed=false;qaxr.step()")
 ok(not p.evaluate('testGame.vr.run.paused'),'Right controller resumes practice')
 p.evaluate("qaxr.s.inputSources[0].gamepad.axes[2]=.36;for(let n=0;n<8;n++)qaxr.step(42)")
 ok(p.evaluate("testGame.vr.run.d")>run['d'],'Genuine Suncrest rider advanced under synthetic controller and clock')
 angle=p.evaluate('testGame.vr.run.heading')
 p.evaluate('qaxr.s.inputSources[1].gamepad.axes[2]=.9;qaxr.step()')
 delta=p.evaluate('testGame.vr.run.heading')-angle
 import math
 ok(abs(abs(delta)-math.radians(15 if mode=='after' else 30))<1e-6,'Right stick uses selected snap angle')
 if mode=='after':
  ok(delta>0,'Positive stick rotates view right')
  prev=p.evaluate('testGame.vr.run.calibrations')
  p.evaluate("qaxr.head={x:.21,y:1.64,z:-.12};qaxr.yaw=.28;qaxr.s.inputSources[1].gamepad.axes[2]=0;qaxr.s.inputSources[0].gamepad.buttons[1].pressed=true;qaxr.step()")
  ok(p.evaluate('testGame.vr.run.paused && Math.abs(testGame.vr.run.height-1.4)<.001') and p.evaluate('testGame.vr.run.calibrations')==prev+1,'Grip recalibrates the shifted head pose while paused at chosen seat height')
  p.evaluate("qaxr.s.inputSources[0].gamepad.buttons[1].pressed=false;qaxr.step();qaxr.s.inputSources[1].gamepad.buttons[4].pressed=true;qaxr.step()")
  ok(not p.evaluate('testGame.vr.run.paused'),'Deliberate press resumes after recenter')
 p.evaluate("qaxr.track=false;qaxr.step()")
 ok(p.evaluate('testGame.vr.run.paused'),'Loss of tracking pauses rider')
 p.evaluate("qaxr.track=true;qaxr.s.visibilityState='hidden';qaxr.s.dispatchEvent(new Event('visibilitychange'));qaxr.step();qaxr.s.visibilityState='visible';qaxr.s.dispatchEvent(new Event('visibilitychange'));qaxr.step()")
 ok(p.evaluate('testGame.vr.run.paused'),'Returning from a hidden session does not start riding by itself')
 if mode=='after':
  p.evaluate('qaxr.step()')
  ok(p.evaluate('testGame.vr.run.paused'),'Held ride button cannot restart practice after visibility and tracking loss')
  p.evaluate("qaxr.s.inputSources[1].gamepad.buttons[4].pressed=false;qaxr.step();qaxr.s.inputSources[1].gamepad.buttons[4].pressed=true;qaxr.step()")
  ok(not p.evaluate('testGame.vr.run.paused'),'Release and press resumes practice after tracking and visibility recovery')
 p.locator('#vr-exit').click();p.wait_for_function("testGame.vr.status==='idle' && testGame.ready && testGame.screen==='menu'",timeout=90000,polling=150)
 ok(p.evaluate('!testGame.vr.engaged && !testGame.world.renderer.xr.isPresenting'),'Exit restores normal menu and releases immersive session')
 ok(p.evaluate('testGame.world.rung')==old['rung'] and p.evaluate('testGame.world.cameraMode')==old['camera'],'Preferred non-VR graphics rung and helmet camera restored')
 ok(p.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.includes('vr-comfort')))")==old['other'],'Practice and exit leave unrelated settings and saved games unchanged')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None,headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 try:
  c=b.new_context(viewport={'width':w,'height':h},has_touch=mobile,service_workers='block')
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith(('data:','blob:')) else r.abort())
  c.add_init_script("if(!localStorage.getItem('aw2.settings')){localStorage.setItem('aw2.settings',JSON.stringify({quality:"+json.dumps(quality)+",auto:false,boardhelp:true,sound:false,camera:'eyes'}));localStorage.setItem('aw2.player',JSON.stringify({board:"+json.dumps(mobile)+"}));}window.requestAnimationFrame=()=>1")
  if a.synthetic:c.add_init_script(VIRTUAL)
  p=c.new_page();p.set_default_timeout(15000);p.set_default_navigation_timeout(120000)
  p.on('pageerror',lambda e:report['pageErrors'].append(str(e)));p.on('console',lambda m:report['shaderErrors'].append(m.text[:260]) if m.type=='error' and ('shader' in m.text.lower() or 'THREE.' in m.text) else None)
  test();ok(not report['pageErrors'] and not report['shaderErrors'],'No page or shader errors');report['passed']=True
 except Exception as e:
  report['failure']=str(e);report['passed']=False
  try:report['lastText']=p.locator('body').inner_text()[-2200:];snap('failure')
  except Exception:pass
  raise
 finally:b.close();server.shutdown();server.server_close();(out/(tag+'.json')).write_text(json.dumps(report,indent=2)+'\n')
