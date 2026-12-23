"""Real entry; two consecutive High-quality ordinary piste unloads.
Usage: CHROMIUM=/path/to/chromium python tools/robot-e6-lifecycle.py GAME_ROOT OUT.json
Use optional --offline to isolate the real optional loader in a browser that loses network access.
Requires QA Playwright and the game's installed esbuild. Only localhost is permitted.
"""
import functools,http.server,json,os,pathlib,subprocess,sys,threading,time,traceback
from playwright.sync_api import sync_playwright
root=pathlib.Path(sys.argv[1]).resolve();dest=pathlib.Path(sys.argv[2]);dest.parent.mkdir(parents=True,exist_ok=True)
offline="--offline" in sys.argv[3:]
obs="""
window.e6Life={ready:()=>!!world?.scenery&&!busy&&screen==='menu',watch(){
 const f=world.scenery.forest, watch={},record=(k,x)=>{if(!x)throw Error('Missing '+k);watch[k]=0;x.addEventListener('dispose',()=>watch[k]++)}
 record('wellTexture',f.well?.texture);record('layeredMaterial',f.layeredMaterial);record('plainCrown',f.crowns[0]);record('barkMaterial',f.barkMaterial);
 this.retired=watch;return {m:course.m.id,rung:world.rung,memory:{...world.renderer.info.memory},draws:world.renderer.info.render.calls}
},next:async function(){player.n=(player.n+1)%mountains.length;player.r=0;await menu(true);if(busy||!this.ready())throw Error('Failed to return to menu');return {...this.retired}},snapshot:()=>({m:course.m.id,memory:{...world.renderer.info.memory},draws:world.renderer.info.render.calls})};
"""
es="const f=require('fs'),path=require('path');require('esbuild').build({stdin:{contents:f.readFileSync(0,'utf8'),resolveDir:path.resolve('src'),sourcefile:'main.js'},bundle:true,write:false,minify:true,target:'es2021',define:{__TEST__:'false'}}).then(r=>process.stdout.write(r.outputFiles[0].contents));"
code="import {loadHeads} from './real-head.js';window.e6Retry=loadHeads" if offline else (root/'src/main.js').read_text()+obs
bundle=subprocess.check_output(['node','-e',es],cwd=root,input=code.encode())
names=['style','resort','phone','e4-menu','e4-ride','e4-phone']
html=(root/'index.html').read_text().replace('/* STYLES */','\n'.join((root/'src'/(n+'.css')).read_text() for n in names)).replace('/* GAME */',bundle.decode().replace('</script','<\\/script')).encode()
if offline:html=b'<!DOCTYPE html><title>Optional face loader connectivity check</title><script>'+bundle+b'</script>'
class Local(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_): pass
 def do_GET(self):
  if self.path.split('?')[0]!='/':return super().do_GET()
  self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(html)));self.end_headers();self.wfile.write(html)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Local,directory=str(root/'public')));threading.Thread(target=srv.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(srv.server_port)
r={'quality':'high','transitions':[],'assetFailures':[],'pageErrors':[],'externalBlocked':[]};start=time.monotonic()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
  c=b.new_context(viewport={'width':560,'height':320},service_workers='block');r['chromium']=b.version
  c.route('**/*',lambda t:t.continue_() if t.request.url.startswith((url+'/','data:','blob:')) else(r['externalBlocked'].append(t.request.url),t.abort())[1])
  c.add_init_script("if(location.protocol==='http:')localStorage.setItem('aw2.settings',JSON.stringify({auto:false,quality:'high',sound:false}))")
  p=c.new_page();p.on('pageerror',lambda e:r['pageErrors'].append(str(e)));p.on('response',lambda x:r['assetFailures'].append([x.status,x.url.removeprefix(url)]) if x.status>=400 else None)
  p.goto(url,wait_until='domcontentloaded',timeout=120000)
  if offline:
   since=time.monotonic();r['scope']='Standalone real optional loader; browser offline, then online. No game frame sampling.';r['requests']=[];r['failed']=[]
   # Playwright routing can bypass offline emulation; disable the route for
   # this localhost-only page, which imports nothing after bundling.
   c.unroute('**/*')
   p.on('request',lambda x:r['requests'].append([round(time.monotonic()-since,3),x.url.removeprefix(url)]))
   p.on('requestfailed',lambda x:r['failed'].append([round(time.monotonic()-since,3),x.url.removeprefix(url),x.failure]))
   c.set_offline(True);assert not p.evaluate('navigator.onLine')
   p.evaluate('window.e6Retry()');c.set_offline(False);assert p.evaluate('navigator.onLine')
   p.evaluate('window.e6Retry()');p.wait_for_timeout(30500);p.evaluate('window.e6Retry()');p.evaluate('window.e6Retry()')
   assert len(r['requests'])==2 and r['failed'] and [404,'/assets/heads.bin'] in r['assetFailures'],r
  for i in range(0 if offline else 2):
   p.wait_for_function("window.e6Life?.ready() && !!document.querySelector('.home')",timeout=240000)
   p.evaluate("()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))")
   row={'before':p.evaluate('window.e6Life.watch()')};r['transitions'].append(row)
   row['disposeEvents']=p.evaluate('window.e6Life.next()');row['after']=p.evaluate('window.e6Life.snapshot()')
  b.close()
except Exception:r['failure']=traceback.format_exc();raise
finally:
 r['actualElapsedSeconds']=round(time.monotonic()-start,3);dest.write_text(json.dumps(r,indent=2)+'\n');srv.shutdown();srv.server_close()
