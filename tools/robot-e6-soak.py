#!/usr/bin/env python3
"""Local-only, actual single-page E6 mountain soak. See NOTES.md for fidelity and dependencies.
Default = 7,200 continuous measured seconds after first WebGL scene. Shorter --seconds is diagnostic ONLY.
The robot pilot drives game actions/controls; observation never replaces real RAF or the game clock."""
import argparse, collections, datetime, functools, hashlib, http.server, importlib.util, json, os, pathlib, re, shutil, subprocess, sys, threading, time, traceback, uuid
from playwright.sync_api import sync_playwright
script=pathlib.Path(__file__).resolve().parent
parser=argparse.ArgumentParser();parser.add_argument('root',type=pathlib.Path);parser.add_argument('out',type=pathlib.Path);parser.add_argument('--seconds',type=int,default=7200);parser.add_argument('--width',type=int,default=640);parser.add_argument('--height',type=int,default=360);parser.add_argument('--sample',type=int,default=10);parser.add_argument('--pause',type=float,default=.5)
parser.add_argument('--first-lap-seconds',type=int,default=0,help='Optional wall-clock target per first circuit descent; still requires real verified movement. Later circuits use normal lengths.')
a=parser.parse_args();root=a.root.resolve();out=a.out.resolve();out.mkdir(exist_ok=True,parents=True)
if any((out/n).exists() for n in ['timeline.jsonl','run.json','start.json']):raise SystemExit('Use an unused output directory. Existing evidence is never overwritten.')
from e6_itinerary import Tour
import e6_itinerary
utc=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')
mono=time.monotonic;zero=None;stopped=None;began=mono();runid=uuid.uuid4().hex;dur=lambda:round(mono()-(zero if zero is not None else began),3)
events=collections.Counter();tallies=collections.Counter();deltas=[];lastsample=None;peakJS=0;samples=0;error=None;terminated=False;coverage=None;ctx=None;sv=None;startUTC=None
def record(kind,**v):
 events[kind]+=1;v={'event':kind,'utc':utc(),'elapsed':dur(),'phase':'soak' if zero is not None else 'entry',**v}
 with (out/'timeline.jsonl').open('a',encoding='utf8') as f:f.write(json.dumps(v,separators=(',',':'),default=str)+'\n')
def emit(v):
 if not isinstance(v,dict):v={'info':str(v)}
 record('tour',detail=v)
def put(file,v):
 tmp=out/(file+'.tmp');tmp.write_text(json.dumps(v,indent=2,default=str)+'\n');tmp.replace(out/file)
def snapshot():return {'runId':runid,'startUtc':startUTC,'nowUtc':utc(),'durationTargetSeconds':a.seconds,'elapsedSoakSeconds':round((stopped if stopped is not None else mono())-zero,3) if zero is not None else 0,'events':dict(events),'telemetrySamples':samples,'peakObservedCDPJsUsedBytes':peakJS,'coverage':coverage,'error':error,'completedInterval':terminated}
def sample():
 global lastsample,peakJS,samples
 s=page.evaluate('e6Drain()');h=cdp.send('Runtime.getHeapUsage');s['cdpHeap']=h;peakJS=max(peakJS,h['usedSize']);s['metricScope']='single-page renderer JS; allocated WebGL objects are counts, not VRAM bytes';lastsample=s;samples+=1;record('sample',data=s);put('status.json',snapshot())
 if s['state'].get('fatal') or s['state'].get('lost'):raise RuntimeError('Game reported fatal or context lost: '+str(s['state']))
 if s['nonfinite']:raise RuntimeError('Non-finite rider in live RAF sample')
def fatal(msg):return lambda err=None:record(msg,reason=str(err)[:1600])
def console(msg):
 if msg.type in ['error','warning']:record('console-'+msg.type,text=msg.text[:480],location=msg.location)
try:
 es="""const fs=require('fs'),p=require('path');require('esbuild').build({stdin:{contents:fs.readFileSync(0,'utf8'),sourcefile:'main.js',resolveDir:p.resolve('src')},bundle:true,write:false,target:'es2021',minify:true,define:{__TEST__:'true'}}).then(r=>process.stdout.write(r.outputFiles[0].contents)).catch(e=>{console.error(e);process.exitCode=1})"""
 src=(root/'src/main.js').read_text()+'\n'+(root/'tools/robot-probe.js').read_text()+'\n'+(script/'robot-e6-observe.js').read_text()+'\n'+getattr(e6_itinerary,'OBSERVER','')
 bundle=subprocess.check_output(['node','-e',es],cwd=root,input=src.encode())
 shell=(root/'index.html').read_text()
 order=re.search(r"\[([^\]]*?'style'[^\]]*)\]\.map\(f=>fs.readFile",(root/'tools/build.mjs').read_text());names=re.findall(r"'([\w-]+)'",order.group(1)) if order else ['style','resort','phone','e4-menu','e4-ride','e4-phone']
 css='\n'.join((root/'src'/(n+'.css')).read_text() for n in names)
 assert shell.count('/* STYLES */')==shell.count('<script>/* GAME */</script>')==1
 html=shell.replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/game.js"></script>').encode()
 class Handler(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*_):pass
  def do_GET(self):
   path=self.path.split('?')[0];v=({'/':(html,'text/html;charset=utf-8'),'/index.html':(html,'text/html;charset=utf-8'),'/game.js':(bundle,'application/javascript')}).get(path)
   if not v:return super().do_GET()
   self.send_response(200);self.send_header('Content-type',v[1]);self.send_header('Content-length',str(len(v[0])));self.end_headers();self.wfile.write(v[0])
 sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=root/'public'));threading.Thread(target=sv.serve_forever,daemon=True).start();url='http://127.0.0.1:%d/'%sv.server_port
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM',shutil.which('chromium')),headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking','--no-default-browser-check','--disable-renderer-backgrounding','--disable-background-timer-throttling','--enable-precise-memory-info'])
  ctx=br.new_context(viewport={'width':a.width,'height':a.height},device_scale_factor=1,service_workers='block',accept_downloads=True)
  def local(r):
   if r.request.url.startswith((url,'data:','blob:')):return r.continue_()
   record('blocked-external',url=r.request.url.split('?')[0]);r.abort()
  ctx.route('**/*',local)
  # Independent browser timer emits during long Playwright readiness/selector waits; main-thread stalls delay it honestly.
  ctx.expose_binding('e6Heartbeat',lambda source,x:record('browser-heartbeat',data=x))
  ctx.add_init_script((script/'robot-e6-instrument.js').read_text());page=ctx.new_page();page.set_default_timeout(60000);cdp=ctx.new_cdp_session(page)
  page.on('console',console);page.on('pageerror',fatal('page-error'));page.on('crash',fatal('page-crash'));page.on('response',lambda r:record('http-error',code=r.status,path=r.url.removeprefix(url)) if r.status>=400 else None)
  page.on('requestfailed',lambda r:record('request-failure',reason=r.failure,url=r.url.removeprefix(url).split('?')[0]))
  page.goto(url,wait_until='domcontentloaded');page.wait_for_selector('[data-trailhead=menu]');page.locator('[data-trailhead=menu]').click()
  page.wait_for_function("typeof e6State==='function' && e6State().frame>0 && e6State().screen==='menu' && !e6State().busy",timeout=150000)
  gpu=page.evaluate("""()=>{const gl=document.getElementById('game').getContext('webgl2'),e=gl.getExtension('WEBGL_debug_renderer_info');return {webgl:gl.getParameter(gl.VERSION),vendor:e&&gl.getParameter(e.UNMASKED_VENDOR_WEBGL),renderer:e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL)}}""")
  tour=Tour(page,emit);tour.firstlap=a.first_lap_seconds;record('entry-complete',telemetry=page.evaluate('e6Drain()'));startUTC=utc();zero=mono();nextsample=zero
  put('start.json',{'runId':runid,'startUtc':startUTC,'browser':br.version,'gpu':gpu,'actualViewport':[a.width,a.height],'sourceMainSHA256':hashlib.sha256((root/'src/main.js').read_bytes()).hexdigest(),'observerBundleSHA256':hashlib.sha256(bundle).hexdigest(),'css':names,'targetSeconds':a.seconds,'firstLapRideSeconds':a.first_lap_seconds,'oneTabOneContext':True})
  record('soak-start',target=a.seconds);print('START',runid,startUTC,flush=True)
  while True:
   if mono()>=nextsample:
    sample();nextsample=mono()+a.sample
   if mono()-zero>=a.seconds:break
   tour.step()
   coverage=tour.summary()
   page.wait_for_timeout(max(0,min(a.pause,a.seconds-(mono()-zero)))*1000)
  sample();stopped=mono();terminated=True;coverage=tour.summary();record('soak-end',actual=round(stopped-zero,3))
  put('status.json',snapshot());ctx.close();br.close()
except BaseException as ex:
 stopped=mono();error={'type':type(ex).__name__,'message':str(ex)[:1600],'trace':traceback.format_exc()[-3800:]};record('harness-exit',**error);print(traceback.format_exc(),flush=True)
finally:
 if sv:sv.shutdown()
 put('run.json',snapshot());print('END',runid,snapshot(),flush=True)
if error:sys.exit(2)
