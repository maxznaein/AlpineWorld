"""Local fresh-player harness. Run: python journey.py ROOT OUT {before,after} {desktop,phone} [--shots] [--route story|practice|free] [--ultra].
Needs the project's existing esbuild and QA-only Python Playwright/local CHROMIUM. No storage writes or test controls.
"""
import argparse,functools,http.server,json,os,pathlib,subprocess,threading,time,traceback
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('root',type=pathlib.Path);ap.add_argument('out',type=pathlib.Path);ap.add_argument('phase');ap.add_argument('device',choices=['desktop','phone']);ap.add_argument('--shots',action='store_true');ap.add_argument('--route',choices=['story','practice','free'],default='story');ap.add_argument('--ultra',action='store_true');ap.add_argument('--explore',action='store_true');a=ap.parse_args();root=a.root.resolve();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
prefix='-'.join([a.phase,a.device,a.route,'pictures' if a.shots else 'timed']+(['ultra'] if a.ultra else []))
# Production branches and film settings; read-only samples AVAILABLE TO TEST (no test-only main or robot, which holds the film).
obs="""Object.defineProperty(window,'e5Read',{value:()=>({screen,busy,film:!!film.on,countdown,draws:world?.renderer?.info?.render?.calls,quality:prefs.quality,auto:prefs.auto,rung:world?.rung,renderedTier:world?.quality,step:career.view().step,stage:career.view().stage,steer:runControls?.input?.steer,r:rider?{x:rider.x,d:rider.d,yaw:rider.yaw,time:rider.time,speed:rider.speed,edge:rider.edge}:null})})"""
# Observe the exact fixed step where a translated user input actually changes the rider's heading/edge/position.
src=(root/'src/main.js').read_text();mark='while(accumulator>=step&&rider&&!rider.ended){'
assert src.count(mark)==1 and src.count('      tally?.tick(rider)')==1
src=src.replace(mark,mark+"\nconst e5held=runControls?.input?.steer,e5pre=e5held&&!window.e5ClearTurn?[rider.x,rider.d,rider.yaw,rider.edge,rider.speed]:null;")
src=src.replace('      tally?.tick(rider)',"""      if(!window.e5Turn&&e5pre && (Math.abs(rider.yaw-e5pre[2])>0.000001 || Math.abs(rider.edge-e5pre[3])>0.000001) && rider.speed>0)window.e5Turn={ms:performance.now(),held:e5held,before:e5pre,after:[rider.x,rider.d,rider.yaw,rider.edge,rider.speed],time:rider.time};
      if(!window.e5ClearTurn&&e5pre&&Math.abs(e5held)>.08&&rider.contact&&rider.speed>.16&&Math.abs(rider.yaw)>.012)window.e5ClearTurn={ms:performance.now(),held:e5held,before:e5pre,after:[rider.x,rider.d,rider.yaw,rider.edge,rider.speed],time:rider.time};
      tally?.tick(rider)""")
es="const f=require('fs'),path=require('path');let main=f.readFileSync(0,'utf8');require('esbuild').build({stdin:{contents:main,resolveDir:path.resolve('src'),sourcefile:'main.js'},bundle:true,write:false,minify:true,target:'es2021',define:{__TEST__:'false'}}).then(r=>process.stdout.write(r.outputFiles[0].contents));"
js=subprocess.check_output(['node','-e',es],input=(src+'\n'+obs).encode(),cwd=root)
import re,base64,hashlib
order=re.search(r"\[([^\]]*?'style'[^\]]*)\]\.map\(f=>fs.readFile", (root/'tools/build.mjs').read_text())
names=re.findall(r"'([\w-]+)'",order.group(1)) if order else ['style','resort','phone','e4-menu','e4-ride','e4-phone']
css='\n'.join((root/'src'/(n+'.css')).read_text() for n in names);html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('/* GAME */',js.decode().replace('</script','<\\/script')).encode()
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
 def do_GET(self):
  if self.path.split('?')[0] not in ['/','/index.html']:return super().do_GET()
  self.send_response(200);self.send_header('content-type','text/html;charset=utf-8');self.send_header('content-length',str(len(html)));self.end_headers();self.wfile.write(html)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'public')));threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}/'
touch=a.device=='phone';size={'width':390,'height':844} if touch else {'width':1280,'height':720}
r={'gameSourceSHA256':hashlib.sha256((root/'src/main.js').read_bytes()).hexdigest(),'phase':a.phase,'device':a.device,'route':a.route,'shots':a.shots,'ultra':a.ultra,'cssOrder':names,'viewport':size,'events':[],'externalBlocked':[],'assetFailures':[],'pageErrors':[]}
def save():(out/(prefix+'.json')).write_text(json.dumps(r,indent=2)+'\n')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking','--no-default-browser-check'])
 c=b.new_context(viewport=size,has_touch=touch,is_mobile=touch,device_scale_factor=1,service_workers='block')
 c.route('**/*',lambda t:t.continue_() if t.request.url.startswith((url,'data:','blob:')) else(r['externalBlocked'].append(t.request.url.split('?')[0]),t.abort())[1])
 c.add_init_script("""if(location.protocol==='http:'){window.e5Fresh=Object.keys(localStorage);window.e5Events=[];for(const type of ['pointerdown','pointerup','keydown'])document.addEventListener(type,e=>window.e5Events.push({type,t:performance.now(),target:e.target.closest('[data-do],button')?.getAttribute('data-do')||e.target.closest('button')?.textContent||e.code||e.target.className}),true)}""")
 p=c.new_page();cdp=c.new_cdp_session(p);p.set_default_timeout(120000);p.on('pageerror',lambda e:r['pageErrors'].append(str(e)));p.on('response',lambda rsp:r['assetFailures'].append([rsp.status,rsp.url.removeprefix(url)]) if rsp.status>=400 else None);start=time.monotonic()
 def wait(expr):p.wait_for_function('()=>('+expr+')',polling=160,timeout=240000)
 def shot(key):
  if a.shots:
   if touch:assert p.evaluate("navigator.maxTouchPoints>0 && matchMedia('(pointer:coarse)').matches"), 'phone emulation changed before screenshot'
   # Device-composited PNG/JPEG pipeline, no HTML recreation or artificial RAF.
   data=cdp.send('Page.captureScreenshot',{'format':'jpeg','quality':85,'fromSurface':True,'captureBeyondViewport':False});(out/(prefix+'-'+key+'.jpg')).write_bytes(base64.b64decode(data['data']))
   if touch:assert p.evaluate("navigator.maxTouchPoints>0 && matchMedia('(pointer:coarse)').matches"), 'phone emulation changed after screenshot'
 def record(key,sel='body',photo=True):
  node=p.locator(sel).first;d=node.evaluate(r"""el=>({t:performance.now(),words:el.innerText.trim().split(/\s+/).length,text:el.innerText.trim().slice(0,1800),buttons:[...el.querySelectorAll('button,summary')].filter(e=>e.getClientRects().length&&!e.closest('[inert]')).map(e=>({key:e.dataset.do||e.className,name:e.getAttribute('aria-label')||e.innerText.trim()})),touch:{points:navigator.maxTouchPoints,coarse:matchMedia('(pointer:coarse)').matches},state:window.e5Read?.()})""");d['event']=key;r['events'].append(d);save();print(prefix,key,round(d['t']/1000,2),d['text'][:200].replace('\n',' | '),flush=True)
  if photo:shot(key)
 def click(sel):
  l=p.locator(sel).first
  # Real hit testing and stable position are used for each action; never force a click or call game actions.
  if touch:l.tap(timeout=160000)
  else:l.click(timeout=160000)
 try:
  p.goto(url,wait_until='domcontentloaded',timeout=240000);r['initialStorage']=p.evaluate('window.e5Fresh');r['browser']=b.version
  if a.shots and p.locator('#loading:visible').count():record('initial-loading','#loading')
  if a.phase=='after' and a.route=='practice':
   wait("document.querySelector('[data-trailhead=lesson]')");record('trailhead','.trailhead')
  else:
   if a.phase=='after':
    wait("document.querySelector('[data-trailhead]')");click('[data-trailhead=menu]')
   wait('document.querySelector(".home") && !window.e5Read()?.busy');record('home','#slide-0')
  if a.route=='story':
   click('#slide-0 [data-main]');wait("document.querySelector('.cut-skip') || document.querySelector('[data-first-lesson]')");wait("document.querySelector('.cut-skip') || (document.querySelector('[data-first-lesson]')&& !window.e5Read().busy)"); 
   if p.locator('.cut-skip:visible').count():
    record('cinematic','.cut-skip >> xpath=..');click('.cut-skip')
   record('brief','#pop .career');click('[data-first-lesson]')
  elif a.route=='free':
   click('#tab-2');record('free-choice','#slide-2');click('[data-do=free-open]');record('free-ready','#slide-2');click('#slide-2 [data-main]')
  else:
   click('[data-trailhead=lesson]')
  wait("document.querySelector('#surface') && window.e5Read()?.r && !e5Read().busy && document.querySelector('#loading.faded')");record('ride-before-turn','#surface',a.shots)
  if touch:
   pad=p.locator('.steer-pad');box=pad.bounding_box();assert box
   x=box['x']+box['width']*.88;y=box['y']+box['height']*.5
   if a.route=='practice' or not a.shots:
    x=size['width']*.39;y=size['height']*.48
    r['gesture']='drag on open snow to the right';r['steerHit']=p.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest("#surface")&&!document.elementFromPoint(x,y)?.closest("button,.steer-pad")',[x,y])
   else:
    r['gesture']='hold the right arrow area of the steering pad';r['steerHit']=p.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest(".steer-pad")',[x,y])
   assert r['steerHit']
   cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]})
   if a.route=='practice' or not a.shots:cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+85,'y':y,'id':1}]})
  else:p.keyboard.down('ArrowRight')
  wait('window.e5Turn && window.e5ClearTurn');r['firstTurn']=p.evaluate('window.e5Turn');r['clearTurn']=p.evaluate('window.e5ClearTurn');r['actionsToFirstTurn']=p.evaluate('window.e5Events');r['wallToConfirmationS']=round(time.monotonic()-start,3)
  if touch:cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  else:p.keyboard.up('ArrowRight')
  if a.phase=='after' and a.route=='practice':
   expected_before='Drag left or right on the snow' if touch else 'Press ← or → to turn'
   expected_after='Hold Brake to stop in the box' if touch else 'Hold ↓ to stop in the box'
   assert expected_before in next(e['text'] for e in r['events'] if e['event']=='ride-before-turn'), 'Wrong first steer cue'
   wait('document.querySelector("#first-steer")?.textContent==='+json.dumps(expected_after))
  record('first-turn','#surface');r['finalStorageKeys']=p.evaluate('Object.keys(localStorage)');r['graphics']=p.evaluate("""()=>{const gl=document.querySelector('canvas').getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return {renderer:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),dpr:devicePixelRatio,coarse:matchMedia('(pointer:coarse)').matches,state:e5Read()}}""");save()

  if a.explore or a.ultra:
   def act(key):click('[data-do="'+key+'"]:visible')
   def hold(key,side,seconds):
    if touch:
     if side=='left' or side=='right':
      bx=p.locator('.steer-pad').bounding_box()
      x=bx['x']+bx['width']*(.12 if side=='left' else .88);y=bx['y']+bx['height']*.5
     else:
      bx=p.locator('[data-hold="'+side+'"]:visible').first.bounding_box();x=bx['x']+bx['width']*.5;y=bx['y']+bx['height']*.5
     cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]});p.wait_for_timeout(seconds*1000);cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    else:
     p.keyboard.down(key);p.wait_for_timeout(seconds*1000);p.keyboard.up(key)
   def pause():
    if touch:act('pause')
    else:p.keyboard.press('Escape')
    wait("document.querySelector('#pop .paused')")
   # First direction change, stop, and push; these are real controls, with live simulation running.
   for key,control in [('ArrowLeft','left'),('ArrowDown','brake'),('ArrowUp','tuck')]:
    hold(key,control,1.5);record('try-'+control,'#surface',False)
   pause();record('pause','#pop .paused')
   act('help');record('controls','#pop .modal')
   click('#pop .m-head button');wait("document.querySelector('#pop .paused')")
   if a.ultra:
    act('options');click('[data-do="quality:ultra"]');wait("e5Read().auto===false&&e5Read().rung===0");r['ultraSelected']=p.evaluate('e5Read()');record('ultra-selected','#pop .modal',False);click('#pop .m-head button');wait("document.querySelector('#pop .paused')")
   act('resume');wait("!document.querySelector('#pop .paused')");record('on-snow'+('-ultra' if a.ultra else ''),'#surface')
   # Five-minute window beginning at initial navigation. Ride, turning and braking between snapshots, observing rather than autopiloting.
   i=0
   while a.explore and time.monotonic()-start<259 and p.locator('#surface').count() and not p.locator('#pop .modal:visible').count():
    for key,control in [('ArrowLeft','left'),('ArrowRight','right'),('ArrowDown','brake'),('ArrowUp','tuck')]:
     hold(key,control,1.2)
     if not p.locator('#surface').count() or p.locator('#pop .modal:visible').count():break
    i+=1
    if p.locator('#surface').count():record('ski-'+str(i),'#surface',False)
   if p.locator('#surface').count() and not p.locator('#pop .modal:visible').count():
    pause();act('quit');wait("document.querySelector('.home') && !e5Read().busy");record('back-to-mountain','.home');click('#slide-0 [data-main]');wait("document.querySelector('.career') || document.querySelector('.cut-skip')");record('story-still-available','#pop .career',False)
   if a.explore:
    # Use the remaining time to read the available full transcript, then verify local return without seeding anything.
    summary=p.locator('#pop details summary:visible').first
    if summary.count() and not summary.evaluate('e=>e.parentElement.open'):summary.click()
    p.wait_for_timeout(max(0,300000-int((time.monotonic()-start)*1000)))
    r['storageBeforeReload']=p.evaluate('Object.keys(localStorage).sort()')
    p.reload(wait_until='domcontentloaded');wait("document.querySelector('.home') && !e5Read().busy");record('returning-after-reload','.home',False);r['storageOnReload']=p.evaluate('window.e5Fresh');r['explorationSeconds']=round(time.monotonic()-start,3)
   save()
 except Exception as e:
  r['error']=str(e);print('ERROR',e,flush=True)
  try:record('failure','body',a.shots)
  except Exception:pass
  save();raise
 finally:c.close();b.close()
srv.shutdown()
