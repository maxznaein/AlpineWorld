"""Offline render benchmark. From an AlpineWorld checkout: python tools/robot-render-matrix.py --root . --browser PATH --out results. Requires existing Python Playwright and local Chromium."""
import argparse,functools,http.server,threading,pathlib,subprocess,json,time,os,math,platform
from playwright.sync_api import sync_playwright
P=argparse.ArgumentParser();P.add_argument('--root',default='.');P.add_argument('--browser',required=True);P.add_argument('--out',required=True);P.add_argument('--samples',type=int,default=3);P.add_argument('--picks',help='Copy baseline scene selections from this JSON');P.add_argument('--only',help='Comma-separated mountain indices, Tarnholt=16');P.add_argument('--resume',action='store_true');P.add_argument('--screens-only',action='store_true')
a=P.parse_args();root=pathlib.Path(a.root).resolve();out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True)
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root)
css='\n'.join((root/'src'/f'{f}.css').read_text() for f in ['style','phone','resort'])
html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/robot-bundle.js"></script>').encode()
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path in ['/','/robot-bundle.js']:
   body=html if self.path=='/' else js;self.send_response(200);self.send_header('Content-Type','text/html' if self.path=='/' else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
  else:super().do_GET()
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'public')));threading.Thread(target=s.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%s.server_port
if not a.screens_only:print('benchmark',root,out,'samples',a.samples,flush=True)
path=out/'matrix.json';report=json.loads(path.read_text()) if a.resume and path.exists() else dict(renderer='Chromium ANGLE/SwiftShader',width=384,height=216,samples=a.samples,cases=[],peaks=[],errors=[],captures=[],bootMs=[])
def save():
 f=path.with_suffix('.tmp');f.write_text(json.dumps(report,indent=2));f.replace(path)
rank=json.loads(pathlib.Path(a.picks).read_text()) if a.picks else None
rungs=['Ultra','High','Medium','Light','Battery','Minimum']
catalog=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import{mountains}from'./src/trails.js';console.log(JSON.stringify(mountains.map(m=>({name:m.name,r:m.all.reduce((best,v,i)=>v[1]>m.all[best][1]?i:best,0),runs:m.all}))))"],cwd=root));catalog.append({'name':'Tarnholt','r':0})
jshelpers="""() => {
const t=testGame, gl=()=>t.world.renderer.getContext(), pix=new Uint8Array(4);
window.syncGpu=()=>{const g=gl();g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,pix);if(g.isContextLost())throw Error('Lost WebGL context');};
window.stage=(fraction)=>{const c=t.course,r=t.r,w=t.world,d=c.length*fraction,x=c.center(d);Object.assign(r,{d,x,y:c.heightAt(x,d),ground:c.heightAt(x,d),time:12,speed:11,yaw:c.direction(d),contact:true});if(c.open)c.follow(r);w.cameraMode='follow';w.rig=null;w.anim=0;w.time=19;w.frame(0,r,true)};
window.rankView=f=>{const w=t.world,ren=w.renderer,orig=ren.render;let count=0;ren.render=(sc,cam)=>{sc.updateMatrixWorld();cam.updateMatrixWorld();const a=cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse).elements;const planes=[0,1,2].flatMap(i=>[-1,1].map(k=>[a[3]+k*a[i],a[7]+k*a[4+i],a[11]+k*a[8+i],a[15]+k*a[12+i]]));sc.traverseVisible(o=>{if(!o.isMesh||o.material?.visible===false)return;const g=o.geometry;if(!g?.attributes?.position)return;const b=o.isInstancedMesh?o:g;if(!b.boundingSphere)b.computeBoundingSphere?.();const s=b.boundingSphere?.clone()?.applyMatrix4(o.matrixWorld);if(s&&o.frustumCulled&&planes.some(([x,y,z,v])=>x*s.center.x+y*s.center.y+z*s.center.z+v < -s.radius*Math.hypot(x,y,z)))return;count+=Math.floor((g.index?.count||g.attributes.position.count)/3)*(o.isInstancedMesh?o.count:1)})};try{stage(f)}finally{ren.render=orig}return {fraction:f,visibleTriangleEstimate:count}};
window.one=()=>{const r=t.world.renderer,begin=performance.now();t.world.frame(1/60,t.r,false);const queued=performance.now();syncGpu();const end=performance.now();return {ms:end-begin,submitMs:queued-begin,draws:r.info.render.calls,triangles:r.info.render.triangles,programs:r.info.programs.length}};
}"""
def page(b,w,h,quality):
 c=b.new_context(viewport={'width':w,'height':h},service_workers='block',has_touch=w==390)
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
 # Hold only the continuous renderer loop: permit genuine load-pacer rAFs and UI events.
 c.add_init_script("""window.d2Tasks=[];try{new PerformanceObserver(a=>a.getEntries().forEach(e=>d2Tasks.push({startMs:e.startTime,durationMs:e.duration}))).observe({type:'longtask',buffered:true})}catch{};const real=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>String(f).includes('Rendering stopped.')?0:real(f);localStorage.setItem('aw2.settings',JSON.stringify({quality:'QUALITY',auto:false,boardhelp:true,sound:false}));""".replace('QUALITY',quality))
 p=c.new_page();p.set_default_timeout(90000);p.on('pageerror',lambda e:report['errors'].append(str(e)));p.on('console',lambda m:report['errors'].append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text) else None)
 p.goto(url,wait_until='domcontentloaded');p.wait_for_function('window.testGame?.ready && testGame.world?.rider && window.robot',polling=50,timeout=180000);p.evaluate(jshelpers);report['KHR_parallel_shader_compile']=p.evaluate("!!testGame.world.renderer.getContext().getExtension('KHR_parallel_shader_compile')");report['bootMs'].append({'viewport':[w,h],'quality':quality,'domToReadyElapsedMs':p.evaluate('performance.now()')})
 return c,p
def pick(p,i):
 t=time.monotonic()
 if i==16:
  p.evaluate("testGame.action('open')");p.wait_for_function("testGame.course?.open && testGame.ready && testGame.screen==='ride'",polling=20,timeout=180000)
 else:p.evaluate("([i,r])=>robot.pick(i,r,'free',false)",[i,catalog[i]['r']])
 return round(1000*(time.monotonic()-t),1)
def summarize(ms):
 v=sorted(ms);return {k:round(v[math.ceil(p*len(v))-1],2) for k,p in [('p50',.5),('p95',.95),('max',1)]}
def capture(b):
 for w,h,q,n,i in [(1024,640,'ultra',0,0),(390,844,'medium',2,16)]:
  c,p=page(b,w,h,q);start=p.evaluate('performance.now()');switch=pick(p,i);task=p.evaluate('start=>window.d2Tasks.filter(x=>x.startMs>=start)',start)
  v=p.evaluate("""([n])=>{testGame.world.setRung(n);stage(.48);const s=one();return {...s,canvas:[testGame.world.canvas.width,testGame.world.canvas.height],course:testGame.course.name}}""",[n]);p.screenshot(path=str(out/f'{catalog[i]["name"]}-{w}x{h}-{q}.png'));report['captures'].append({'viewport':[w,h],'quality':q,'switchMs':switch,'loadLongTasks':task,**v});save();c.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.browser,headless=True,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-background-networking','--disable-dev-shm-usage','--no-sandbox'])
 try:
  if a.screens_only:capture(b)
  else:
   ids=list(map(int,a.only.split(','))) if a.only else list(range(17))
   # Reopen browser context between mountains to avoid WebGL memory drift and carryover during comparison.
   for i in ids:
    if all(any(x['i']==i and x['rung']==n for x in report['cases']) for n in range(6)):continue
    c,p=page(b,384,216,'medium');start=p.evaluate('performance.now()');ms=pick(p,i);tasks=p.evaluate('start=>window.d2Tasks.filter(x=>x.startMs>=start)',start);print('switch',i,ms,flush=True)
    # Screen five fixed downhill stations using frustum-visible indexed triangles, not GPU timings.
    # Keep the exact baseline winning fraction for after. Not a proof of global worst scene.
    samples=[]
    p.evaluate('testGame.world.setRung(0)')
    for f in [.04,.27,.48,.7,.93]:
     samples.append(p.evaluate('f=>rankView(f)',f))
    best=max(samples,key=lambda k:k['visibleTriangleEstimate'])['fraction']
    if rank and any(x['i']==i for x in rank['peaks']):best=next(x['fraction'] for x in rank['peaks'] if x['i']==i)
    peak=dict(i=i,name=catalog[i]['name'],route=p.evaluate('testGame.course.name'),fraction=best,screening=samples,switchMs=ms,loadLongTasks=tasks)
    report['peaks']=[k for k in report['peaks'] if k['i']!=i]+[peak];save()
    for n,quality in enumerate(rungs):
     if any(x['i']==i and x['rung']==n for x in report['cases']):continue
     v=p.evaluate("""([n,f,num])=>{const t=performance.now();testGame.world.setRung(n);stage(f);syncGpu();const switchRenderMs=performance.now()-t;const rows=[];for(let j=0;j<num;j++)rows.push(one());return {switchRenderMs,rows,buffer:[testGame.world.canvas.width,testGame.world.canvas.height],rungActual:testGame.world.rung}}""",[n,best,a.samples])
     row=dict(i=i,mountain=catalog[i]['name'],rung=n,quality=quality,fraction=best,**v,**summarize([x['ms'] for x in v['rows']]));report['cases'].append(row);save();print(i,quality,row['p50'],row['p95'],row['rows'][-1]['triangles'],flush=True)
    c.close()
 finally:b.close();s.shutdown();s.server_close()

