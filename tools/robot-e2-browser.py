"""E2 local game entry-point/visual checks. CHROMIUM=/path/chromium python3 robot-e2-browser.py ROOT before|after desktop|phone OUTPUT [--utc ...].
Real menu, 3-D world, ride, phone, and calendar. No external services. A synthetic local profile controls quality, equipment and date; no trial/medal values are injected.
"""
import argparse,functools,http.server,json,os,pathlib,subprocess,threading
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('root',type=pathlib.Path);ap.add_argument('phase',choices=['before','after']);ap.add_argument('device',choices=['desktop','phone']);ap.add_argument('out',type=pathlib.Path);ap.add_argument('--utc',default='2026-12-22T12:00:00Z');ap.add_argument('--compact-desktop',action='store_true',help='1024×640 Ultra for local software rendering');ap.add_argument('--phone-quality',choices=['eco','high','ultra'],default='high');ap.add_argument('--pilot',action='store_true');ap.add_argument('--guide-only',action='store_true',help='Capture fully settled on-device guide UI');ap.add_argument('--visual-pass',action='store_true',help='Paired pre/post Blue Alley photos; real 3-D post and map checks, staging only initial rider poses');ap.add_argument('--quick-medal',action='store_true');a=ap.parse_args()
root=a.root.resolve();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
mob=a.device=='phone';after=a.phase=='after';w,h=(390,844) if mob else ((1024,640) if a.compact_desktop else (1366,768));q=a.phone_quality if mob else 'ultra';tag=a.phase+'-'+a.device
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root);css='\n'.join((root/'src'/(s+'.css')).read_text() for s in ['style','phone','resort'])
html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/e2.js"></script>').encode()
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path not in ['/','/e2.js']:return super().do_GET()
  body=html if self.path=='/' else js;self.send_response(200);self.send_header('Content-Type','text/html' if self.path=='/' else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(root/'public')));threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}/'
r={'phase':a.phase,'device':a.device,'viewport':[w,h],'quality':q,'touch':mob,'utcSynthetic':a.utc,'checks':[],'pageErrors':[],'shaderErrors':[],'externalBlocked':[]}
def write():(out/(tag+'.json')).write_text(json.dumps(r,indent=2)+'\n')
def ck(cond,msg):
 if not cond:raise AssertionError(msg)
 r['checks'].append(msg);write();print('PASS',msg,flush=True)
def run(p):
 def wait(js):p.wait_for_function('()=>('+js+')',polling=160,timeout=160000)
 def click(k):
  el=p.locator('[data-do="'+k+'"]:visible').first;el.scroll_into_view_if_needed();(el.tap if mob else el.click)()
 def frame(n=1):p.evaluate("n=>{let t=Math.max(performance.now(),window.qt||0);for(let i=0;i<n;i++)testGame.frame(t+=40);window.qt=t}",n)
 def shot(k):
  # Wait for ordinary UI fade-in before freezing the real compositor image.
  p.wait_for_function("()=>[...document.querySelectorAll('.shade,.modal')].filter(e=>e.getClientRects().length).every(e=>Number(getComputedStyle(e).opacity)>.99)",polling=100,timeout=8000)
  frame();p.screenshot(path=str(out/(tag+'-'+k+'.jpg')),type='jpeg',quality=86,timeout=160000)
 def home():
  p.goto(url,wait_until='domcontentloaded');wait('window.testGame?.ready&&testGame.world?.rider&&testGame.screen==="menu"');p.locator('#tab-2').click()
 def ride(id):
  if p.locator('[data-do="free-open"]:visible').count():click('free-open')
  click('open:'+id);wait('testGame.ready&&testGame.screen==="ride"&&testGame.course?.map?.id==="'+id+'"');frame(2)
 def ledger(id):
  home();click('mountain-calendar');el=p.locator('#calendar-area');el.wait_for();opts=el.locator('option').evaluate_all('xs=>xs.map(x=>x.value)')
  if id:el.select_option(id)
  return opts
 def cards():return {s:p.locator('[data-calendar-card='+s+']').inner_text() for s in ('daily','weekly')}
 def mapopen():
  click('phone');click('phone:app:map');p.locator('[data-ride-nav]').wait_for()
 def readSites():return p.evaluate("testGame.trials?.sites.map(s=>({id:s.id,name:s.name,start:s.start,kind:s.kind}))||[]")
 def appcourse():return p.evaluate("()=>({id:testGame.course.map.id,quality:testGame.world.quality,board:!!testGame.r.board,viewport:[innerWidth,innerHeight],touch:navigator.maxTouchPoints>0,drawCalls:testGame.world.renderer.info.render.calls})")
 if a.guide_only:
  home();ride('firnhallow');mapopen();shot('map');click('trial-map');modal=p.locator('.trial-map-modal');modal.wait_for();ck(modal.locator('[data-trial-sign]').count()==10,'Ten fixed-extent guide pins on the native map');shot('guide');return
 if a.visual_pass:
  home();ride('firnhallow');r['native']=appcourse();ck(r['native']['quality']==q and r['native']['board']==mob and r['native']['touch']==mob,'Selected native Firnhallow equipment and quality active')
  def stage(x,d):
   return p.evaluate("""([x,d])=>{const g=testGame,c=g.course,r=g.r,h=c.heightAt(x,d);Object.assign(r,{x,d,time:r.time+.33,y:h,ground:h,speed:0,yaw:0,contact:true,jump:0,down:0,crash:null});c.follow(r);let t=Math.max(window.qt||0,performance.now());const w=g.world,draw=w.renderer.render;try{w.renderer.render=()=>{};for(let n=0;n<6;n++)g.frame(t+=40)}finally{w.renderer.render=draw;window.qt=t}return g.trials?.site?.id??null}""",[x,d])
  import math
  d=988;x=560+34*math.sin(d/300+2)
  # The same co-ordinates in both builds, at the surveyed Blue Alley start. Do
  # not stage any input, score or mark: proximity service itself must arm it.
  armed=stage(x,d);frame();ck((armed=='fh-alley-thread') if after else armed is None,'Matching Blue Alley pose '+('arms the real pole by proximity' if after else 'has no pole in E1'));shot('alley')
  if after:
   ck(p.locator('.trail-card:visible').get_attribute('aria-label')=='Firnhallow field trial','Correct mountain accessible sign label')
   registry=readSites();results=[]
   for idx,site in enumerate(registry):
    if idx:
     click('trial-leave');o=site['start'];observed=stage(o['x'],o['d'])
    else:observed=armed
    item=p.evaluate("""i=>{const g=testGame,root=g.world.scene.getObjectByName('Firnhallow field trials'),obj=root?.children[i],s=g.trials.site;return {id:s?.id,name:s?.name,armed:g.trials.mode,physicallyVisible:!!obj?.visible,postCount:root?.children.filter(x=>x.isGroup).length,dist:Math.hypot(g.r.x-s.start.x,g.r.d-s.start.d)}}""",idx)
    ck(observed==site['id'] and item['armed']=='armed' and item['physicallyVisible'] and item['postCount']==10 and item['dist']<8.75 and site['name'] in p.locator('.trail-card').inner_text(),'Riding beside physical sign arms '+site['name'])
    results.append(item)
   r['onSnowSignSweep']=results
  mapopen();shot('map')
  if after:
   loc=p.locator('[data-ride-nav] [data-trial-sign]');markers=loc.evaluate_all("""es=>es.map(e=>{const v=e.ownerSVGElement.viewBox.baseVal,bb=e.getBBox(),m=e.transform.baseVal.consolidate().matrix;return {id:e.getAttribute('data-trial-sign'),inkBounds:[bb.x+m.e,bb.y+m.f,bb.x+bb.width+m.e,bb.y+bb.height+m.f],chart:[v.width,v.height]}})""");r['mapMarkers']=markers
   ck(len(markers)==10 and all(min(tx['inkBounds'])>=0 and tx['inkBounds'][2]<=tx['chart'][0] and tx['inkBounds'][3]<=tx['chart'][1] for tx in markers),'All ten actual phone-map marker glyphs fit inside the native SVG chart, including Blue Alley')
   click('trial-map');modal=p.locator('.trial-map-modal');modal.wait_for();ck(all(s['name'].casefold() in modal.inner_text().casefold() for s in registry),'Native Firnhallow guide lists every start');shot('guide')
  return
 if not a.quick_medal:
  opts=ledger('firnhallow' if after else 'tarnholt');r['calendarAreas']=opts
  ck(len(set(opts))==(18 if after else 17) and ('firnhallow' in opts)==after and 'tarnholt' in opts,'Noticeboard lists '+('both open mountains independently' if after else 'Tarnholt but no Firnhallow area in E1'))
  shot('calendar');home();ride('firnhallow');r['native']=appcourse();ck(r['native']['quality']==q and r['native']['board']==mob and r['native']['touch']==mob,'Actual native Firnhallow with selected equipment, viewport and graphics')
  sites=readSites();r['sites']=sites
  ck(len({s['id'] for s in sites})==(10 if after else 0),'Firnhallow '+('registers ten unique field trials' if after else 'has no field trials in E1'))
  shot('summit');mapopen()
  guide=p.locator('[data-do="trial-map"]:visible');ck(bool(guide.count())==after,'Native Firnhallow phone map '+('links to field guide' if after else 'has no field-guide control in E1'));shot('map')
  if after:
   click('trial-map');modal=p.locator('.trial-map-modal');modal.wait_for();s=modal.inner_text();r['guide']=s;ck('firnhallow' in s.lower() and all(x['name'].casefold() in s.casefold() for x in sites),'Field guide names Firnhallow and lists all ten real poles');shot('guide')
  if not after:return
  home();ride('tarnholt');r['tarnholt']=[x['id'] for x in readSites()];ck(len(r['tarnholt'])==22 and 'duck-village' in r['tarnholt'] and 'tarnholt-together' in r['tarnholt'] and not any(i.startswith('fh-') for i in r['tarnholt']),'Tarnholt still loads its 22 legacy field signs under the original IDs');mapopen();click('trial-map');ck('tarnholt' in p.locator('.trial-map-modal').inner_text().lower(),'Tarnholt opens its own named guide after switch')
 if after:
  ledger('firnhallow');initial=cards();r['initialCards']=initial;ck(all(all(m in x.lower() for m in ('bronze','silver','gold')) for x in initial.values()),'Both Firnhallow cards give bronze, silver and gold goals');click('calendar-ride');wait('testGame.ready&&testGame.screen==="ride"&&testGame.trials?.mode==="armed"');frame(2);daily=p.evaluate("()=>({id:testGame.trials.site.id,name:testGame.trials.site.name,kind:testGame.trials.site.kind,start:testGame.trials.site.start,pos:[testGame.r.x,testGame.r.d],board:testGame.r.board,map:testGame.course.map.id})");r['launched']=daily
  ck(daily['map']=='firnhallow' and daily['board']==mob and daily['name'].casefold() in initial['daily'].casefold(),'Ride daily opens matching Firnhallow pole on selected equipment');box=p.locator('.trail-card:visible');ck(daily['name'] in box.inner_text() and 'Push off' in box.inner_text(),'On-snow sign card is armed with push-off instructions');shot('sign')
  if a.pilot:
   # Use only real control events: run all simulation frames; skip GPU presentation between them.
   p.keyboard.down('ArrowUp');pilot=p.evaluate("""()=>{const g=testGame,w=g.world,draw=w.frame,s=g.trials.site,held=new Set();let t=Math.max(performance.now(),window.qt||0),n=0;const key=(k,on)=>{if(held.has(k)===on)return;if(on)held.add(k);else held.delete(k);window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{key:k,code:k,bubbles:true,cancelable:true}))};try{w.frame=()=>{};for(;n<5600&&!g.trials.result&&g.trials.site;n++){const r=g.r,a=Math.max(4,Math.min(20,r.speed*.85+2)),aim=s.path(r.d+a).x,target=Math.atan2(aim-r.x,a)-r.yaw;key('ArrowLeft',target<-.12);key('ArrowRight',target>.12);g.frame(t+=80)}}finally{for(const k of [...held])key(k,false);w.frame=draw;window.qt=t}return {n,site:s.id,piste:s.piste,medal:g.trials.result,progress:g.trials.progress,mode:g.trials.mode,falls:g.r.falls,pos:[g.r.x,g.r.d]}}""");p.keyboard.up('ArrowUp');r['pilot']=pilot;write();ck((pilot.get('medal') or {}).get('medal') in ['bronze','silver','gold'],'Live physics with normal controls earns an actual field medal');frame();shot('medal');ledger('firnhallow');persist=cards();r['persistedCards']=persist;ck(all(initial[s]!=persist[s] for s in initial),'Reload retains earned daily and weekly credit on Firnhallow');shot('earned')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 try:
  c=b.new_context(viewport={'width':w,'height':h},has_touch=mob,device_scale_factor=1,service_workers='block');c.route('**/*',lambda tx:tx.continue_() if tx.request.url.startswith((url,'data:','blob:')) else (r['externalBlocked'].append(tx.request.url.split('?')[0]),tx.abort())[1])
  c.add_init_script("""if(!localStorage.getItem('aw2.settings')){localStorage.setItem('aw2.settings',JSON.stringify({quality:%s,auto:false,boardhelp:true,sound:false}));localStorage.setItem('aw2.player',JSON.stringify({board:%s}))}const now=Date.now.bind(Date),offset=Date.parse(%s)-now();Date.now=()=>now()+offset;const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>String(f).includes('Rendering stopped.')?0:raf(f)"""%(json.dumps(q),json.dumps(mob),json.dumps(a.utc)))
  p=c.new_page();p.set_default_timeout(30000);p.set_default_navigation_timeout(160000);p.on('pageerror',lambda e:r['pageErrors'].append(str(e)));p.on('console',lambda m:r['shaderErrors'].append(m.text[:240]) if m.type=='error' and ('shader' in m.text.lower() or 'THREE.' in m.text) else None)
  run(p);ck(not r['pageErrors'] and not r['shaderErrors'] and not r['externalBlocked'],'No uncaught page or shader errors; no external game requests');r['passed']=True
 except Exception as e:
  r['failed']=str(e);r['passed']=False
  try:r['lastText']=p.locator('body').inner_text(timeout=5000)[-1000:]
  except Exception:pass
  raise
 finally:write();b.close();srv.shutdown();srv.server_close()
