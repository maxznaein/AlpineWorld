"""Local optional QA. Compile the real selected scene even if the parallel extension is missing.
Usage: python tools/robot-shader-load.py CHROMIUM_PATH OUT_JSON [--switch-only|--stage-only] (from the project root)."""
import functools,http.server,pathlib,json,subprocess,sys,threading
from playwright.sync_api import sync_playwright
root=pathlib.Path.cwd(); chrome=pathlib.Path(sys.argv[1]).resolve(); dest=pathlib.Path(sys.argv[2]); bundles={}
css='\n'.join((root/'src'/f'{name}.css').read_text() for name in ['style','phone','resort'])
bundles['/']=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/robot-bundle.js"></script>').encode()
bundles['/robot-bundle.js']=subprocess.check_output(['node','tools/robot-build.mjs'])
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path not in bundles:return super().do_GET()
  b=bundles[self.path];self.send_response(200);self.send_header('Content-Type','text/html' if self.path=='/' else 'application/javascript');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'public')));threading.Thread(target=s.serve_forever,daemon=True).start()
report={'scope':'Actual renderer.compile(scene,camera), driver link checks and one post-compile draw. No extension spoofing. Not a speed benchmark.','samples':[],'pageErrors':[],'shaderErrors':[]}
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=str(chrome),headless=True,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-background-networking','--disable-dev-shm-usage','--no-sandbox'])
  p=b.new_page(viewport={'width':384,'height':216})
  p.on('pageerror',lambda e:report['pageErrors'].append(str(e)))
  p.on('console',lambda m:report['shaderErrors'].append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text) else None)
  p.goto('http://127.0.0.1:%s/'%s.server_port,wait_until='domcontentloaded')
  p.wait_for_function('window.testGame?.ready && testGame.world?.rider && window.robot',timeout=180000)
  raceOnly='--switch-only' in sys.argv[3:];stageOnly='--stage-only' in sys.argv[3:]
  if stageOnly:
   report['scope']='Sampled Kestrel/Beaver Ponds switch with actual loading-card phases. A phase may include several coalesced builders; attribution is not a function profiler.'
   report['stages']=p.evaluate("""async()=>{
    const start=performance.now(),card=document.querySelector('#loading p'),events=[],tasks=[];
    const mark=()=>{const label=card.textContent;if(events.at(-1)?.label!==label)events.push({label,startMs:performance.now()-start})};
    const changes=new MutationObserver(mark);changes.observe(card,{childList:true,subtree:true,characterData:true});mark();
    const obs=new PerformanceObserver(l=>{for(const t of l.getEntries())if(t.startTime>=start)tasks.push({startMs:t.startTime-start,durationMs:t.duration})});
    obs.observe({type:'longtask'});const ix=robot.catalog[2].runs.indexOf('Beaver Ponds');if(ix<0)throw Error('Missing course');
    await robot.pick(2,ix,'free',false);const switchMs=performance.now()-start;await new Promise(r=>setTimeout(r,100));
    changes.disconnect();obs.disconnect();return {selected:testGame.course.name,switchMs,events,tasks:tasks.filter(t=>t.startMs<switchMs).map(t=>({...t,phase:events.filter(e=>e.startMs<=t.startMs+3).at(-1)?.label||'initial transition'}))};}""");print(report['stages'],flush=True)
  if raceOnly:
   report['scope']='Overlapping real menu loads; newest selection must own the rider, world and ready UI.'
   result=p.evaluate("""async()=>{const w=testGame.world,begin=w.lastId;
    const first=robot.pick(1,4,'free',false).then(()=>({ok:true}),e=>({ok:false,reason:String(e)}));
    const until=performance.now()+60000;while(!(w.lastId>begin&&w.field?.course.mountain===1&&w.field.sections?.length>0)){
      if(performance.now()>until)throw Error('First course never reached incremental loading');await new Promise(r=>setTimeout(r,2))}
    const supersededSections=w.field.sections.length;
    const second=robot.pick(2,0,'free',false).then(()=>({ok:true}),e=>({ok:false,reason:String(e)}));
    const attempts=await Promise.all([first,second]),c=testGame.course;
    return {attempts,supersededSections,finalMountain:c.mountain,finalRoute:c.route,rendererCourseMatches:w.c===c,screen:testGame.screen,ready:testGame.ready}}""")
   report['race']=result;print(result,flush=True)
  for location in ([] if raceOnly or stageOnly else ['Vento','Tarnholt']):
   if location=='Tarnholt':
    p.evaluate("testGame.action('open')");p.wait_for_function("testGame.ready && testGame.course?.open && testGame.screen==='ride'",timeout=180000)
   p.evaluate('testGame.world.setRung(0)')
   result=p.evaluate("""()=>{const w=testGame.world,r=w.renderer,gl=r.getContext(),t=performance.now();
    const supported=!!gl.getExtension('KHR_parallel_shader_compile'),count=r.compile(w.scene,w.camera).size;gl.flush();
    const badLinks=r.info.programs.filter(p=>!gl.getProgramParameter(p.program,gl.LINK_STATUS)).map(p=>gl.getProgramInfoLog(p.program));
    r.render(w.scene,w.camera);gl.finish();return {reportedMount:testGame.course.m.name,open:!!testGame.course.open,parallelExtension:supported,materials:count,programs:r.info.programs.length,badLinks,glError:gl.getError(),draws:r.info.render.calls,elapsedMs:performance.now()-t};}""")
   report['samples'].append(dict(location=location,**result));dest.write_text(json.dumps(report,indent=2));print(location,result,flush=True)
  b.close()
finally:
 s.shutdown();s.server_close();dest.write_text(json.dumps(report,indent=2))
if '--stage-only' in sys.argv[3:]:raise SystemExit(0 if report.get('stages',{}).get('selected')=='Beaver Ponds' and not report['pageErrors'] else 1)
if '--switch-only' in sys.argv[3:]:
 r=report.get('race',{});raise SystemExit(0 if (r.get('attempts',[{},{}])[1].get('ok') and r.get('finalMountain')==2 and r.get('finalRoute')==0 and r.get('rendererCourseMatches') and r.get('ready') and r.get('screen')=='ride' and not report['pageErrors']) else 1)
if len(report['samples'])!=2 or report['pageErrors'] or report['shaderErrors'] or any(x['badLinks'] or x['glError'] or not x['draws'] for x in report['samples']):raise SystemExit(1)
