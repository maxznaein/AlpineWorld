"""Local E6 image evidence, one genuine release-entry WebGL ride per viewport.
python3 tools/robot-e6-capture.py GAME_ROOT OUTPUT before|after [--device desktop|phone|both]
Set CHROMIUM to an installed, local Chromium executable. QA needs Python Playwright
and the game's existing esbuild. Does not change source, scores or an existing profile.
"""
import argparse, base64, functools, hashlib, http.server, json, os, pathlib, re, subprocess, threading, time
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright
arg=argparse.ArgumentParser(description=__doc__)
arg.add_argument('root',type=pathlib.Path);arg.add_argument('output',type=pathlib.Path);arg.add_argument('phase',choices=('before','after'));arg.add_argument('--device',choices=('desktop','phone','both'),default='both')
a=arg.parse_args();root=a.root.resolve();out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
def utc():return datetime.now(timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
main=(root/'src/main.js').read_bytes()
observer="""Object.defineProperty(window,'captureState',{value:()=>{const rr=world?.renderer, gl=rr?.getContext(), ext=gl?.getExtension('WEBGL_debug_renderer_info');return {screen,busy,ready:ready(),course:course?.m?.id,route:course?.route,mode:course?.mode,name:course?.m?.name,preferences:{quality:prefs.quality,auto:prefs.auto},render:{tier:world?.quality,rung:world?.rung,canvas:[rr?.domElement.width,rr?.domElement.height],calls:rr?.info.render.calls,triangles:rr?.info.render.triangles,frame:rr?.info.render.frame,renderer:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),lost:gl?.isContextLost()},camera:world?.camera?.position.toArray(),rider:rider&&{d:rider.d,x:rider.x,t:rider.time},input:{coarse:matchMedia('(pointer:coarse)').matches,points:navigator.maxTouchPoints,steerPad:!!document.querySelector('.steer-pad')?.getClientRects().length},size:[innerWidth,innerHeight],hud:document.querySelector('#surface')?.innerText?.trim().slice(0,650),events:window.captureEvents}}})"""
es="const f=require('fs'),p=require('path');require('esbuild').build({stdin:{contents:f.readFileSync(0,'utf8'),sourcefile:'main.js',resolveDir:p.resolve('src')},bundle:true,minify:true,write:false,target:'es2021',define:{__TEST__:'false'}}).then(r=>process.stdout.write(r.outputFiles[0].contents));"
bundle=subprocess.check_output(['node','-e',es],input=main+b'\n'+observer.encode(),cwd=root)
order=re.search(r"\[([^\]]*?'style'[^\]]*)\]\.map\(f=>fs.readFile",(root/'tools/build.mjs').read_text())
assert order,'CSS order unavailable'
cssNames=re.findall(r"'([\w-]+)'",order.group(1));css='\n'.join((root/'src'/(s+'.css')).read_text() for s in cssNames)
html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/capture-bundle.js"></script>').encode()
assert b'capture-bundle.js' in html
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
 def do_GET(self):
  path=self.path.split('?')[0]
  if path not in ('/','/capture-bundle.js'):return super().do_GET()
  body,typ=(html,'text/html; charset=utf-8') if path=='/' else (bundle,'text/javascript')
  self.send_response(200);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(root/'public')));threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}/'
def capture(pw,dev):
 touch=dev=='phone';w,h=(390,844) if touch else (1280,720);q='eco' if touch else 'ultra';name=f'{a.phase}-{dev}-{q}';meta=out/(name+'.json');jpg=out/(name+'.jpg')
 r={'startedUTC':utc(),'phase':a.phase,'device':dev,'requestedQuality':q,'viewport':[w,h],'input':'emulated touch' if touch else 'mouse','profile':'disposable; only saved quality/auto seeded for repeatable graphics','productionEntryPlusReadOnlyObserver':True,'sourceSHA256':sha(main),'bundleSHA256':sha(bundle),'cssOrder':cssNames,'cssSHA256':sha(css.encode()),'pageErrors':[],'consoleErrors':[],'asset404':[],'blockedHosts':[],'events':[]}
 def flush():meta.write_text(json.dumps(r,indent=2)+'\n')
 def note(s):r['events'].append([utc(),s]);flush();print(name,s,flush=True)
 note('browser launch')
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-default-browser-check','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 c=b.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,device_scale_factor=1,service_workers='block',accept_downloads=False)
 def route(rt):
  if rt.request.url.startswith((url,'data:','blob:')):rt.continue_()
  else:r['blockedHosts'].append(rt.request.url.split('?')[0]);rt.abort()
 c.route('**/*',route)
 c.add_init_script("""if(location.protocol==='http:'){window.captureEvents=[];for(const e of ['pointerdown','click'])document.addEventListener(e,v=>window.captureEvents.push([v.type,v.pointerType||'',v.isTrusted,v.target.closest('button')?.getAttribute('data-do')||v.target.closest('button')?.id]),true);localStorage.setItem('aw2.settings',JSON.stringify({auto:false,quality:Q}))}""".replace('quality:Q','quality:'+json.dumps(q)))
 p=c.new_page();p.set_default_timeout(90000);cdp=c.new_cdp_session(p);r['browser']=b.version
 p.on('pageerror',lambda e:r['pageErrors'].append(str(e)));p.on('console',lambda m:r['consoleErrors'].append(m.text[:500]) if m.type=='error' else None)
 p.on('response',lambda response:r['asset404'].append([response.status,response.url.removeprefix(url)]) if response.status>=400 else None)
 def click(s):
  button=p.locator(s).first
  button.tap() if touch else button.click()
  note(s)
 try:
  p.goto(url,wait_until='domcontentloaded',timeout=180000)
  click('#tab-2');click('[data-do=free-open]');click('#slide-2 [data-do=start]')
  p.wait_for_function("""window.captureState && captureState().screen==='ride' && captureState().ready && captureState().rider && captureState().render.calls>0 && document.querySelector('#loading.faded') && Number(getComputedStyle(document.querySelector('#loading')).opacity)<.05""",polling=150,timeout=180000)
  start=p.evaluate('captureState()')
  p.wait_for_function('frame=>captureState().render.frame>=frame+2',arg=start['render']['frame'],polling=200,timeout=90000)
  r['beforeCapture']=p.evaluate('captureState()')
  raw=cdp.send('Page.captureScreenshot',{'format':'jpeg','quality':88,'fromSurface':True,'captureBeyondViewport':False})
  jpg.write_bytes(base64.b64decode(raw['data']));r['afterCapture']=p.evaluate('captureState()')
  for state in (r['beforeCapture'],r['afterCapture']):
   assert state['screen']=='ride' and state['ready'] and state['course'] and state['rider'] and state['size']==[w,h],state
   assert state['preferences']=={'quality':q,'auto':False} and state['render']['tier']==q and state['render']['rung']==(4 if touch else 0),state
   assert state['render']['calls']>0 and state['render']['triangles']>0 and not state['render']['lost'] and len(state['camera'])==3
   assert state['input']['coarse']==touch and (state['input']['points']>0)==touch
   assert any(e[0]=='pointerdown' and e[1]==('touch' if touch else 'mouse') and e[2] and e[3]=='start' for e in state['events'])
  assert not r['pageErrors'] and not r['blockedHosts']
  r['image']={'name':jpg.name,'bytes':jpg.stat().st_size,'sha256':sha(jpg.read_bytes())};r['passed']=True;note('capture verified')
 except Exception as e:r['passed']=False;r['error']=str(e);flush();raise
 finally:r['endedUTC']=utc();flush();b.close()
try:
 with sync_playwright() as pw:
  for d in (['desktop','phone'] if a.device=='both' else [a.device]):capture(pw,d)
finally:srv.shutdown();srv.server_close()
