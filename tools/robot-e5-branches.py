"""E5 optional entrances, retained saves and hit targets. QA only. See --help.
Compile the normal __TEST__=false entry and serve it on loopback. No game control hooks.
Only the legacy fixture seeds localStorage; new-profile tests start blank."""
import argparse,functools,http.server,json,os,pathlib,re,subprocess,threading,traceback
from playwright.sync_api import sync_playwright

ap=argparse.ArgumentParser();ap.add_argument('root',type=pathlib.Path);ap.add_argument('out',type=pathlib.Path);ap.add_argument('case',choices=['welcome','menu','story','legacy','old-settings','reduced']);a=ap.parse_args()
root=a.root.resolve();out=a.out.resolve();out.mkdir(exist_ok=True,parents=True)
report={'case':a.case,'assertions':[],'externalBlocked':[],'pageErrors':[],'observed':{},'missingAssets':[]}
def save():(out/(a.case+'.json')).write_text(json.dumps(report,indent=2)+'\n')
def check(msg,test):
 if not test: raise AssertionError(msg)
 report['assertions'].append(msg);save()
def observe(label,x):report['observed'][label]=x;save()

bundle=subprocess.check_output(['node','-e',"""require('esbuild').build({entryPoints:['src/main.js'],bundle:true,write:false,minify:true,target:'es2021',define:{__TEST__:'false'}}).then(x=>process.stdout.write(x.outputFiles[0].contents))"""],cwd=root)
names=re.findall(r"'([\w-]+)'",re.search(r"\[([^\]]*?'style'[^\]]*)\]\.map\(f=>fs.readFile",(root/'tools/build.mjs').read_text()).group(1))
css='\n'.join((root/'src'/(i+'.css')).read_text() for i in names);html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/code.js"></script>').encode()
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
 def do_GET(self):
  path=self.path.split('?')[0]
  if path not in ['/','/index.html','/code.js']:return super().do_GET()
  body=bundle if path=='/code.js' else html
  self.send_response(200);self.send_header('content-type','text/javascript' if path=='/code.js' else 'text/html;charset=utf-8');self.send_header('content-length',str(len(body)));self.end_headers();self.wfile.write(body)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'public')));threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}/'
snap="Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]))"
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block',reduced_motion='reduce' if a.case=='reduced' else 'no-preference');c.route('**/*',lambda t:t.continue_() if t.request.url.startswith((url,'blob:','data:')) else(report['externalBlocked'].append(t.request.url.split('?')[0]),t.abort())[1])
 if a.case=='legacy' or a.case=='old-settings':
  fixture={'aw2.settings':json.dumps({'quality':'eco','auto':False,'sound':False,'v29':True,'controls':True,'lefty':True},separators=(',',':'))}
  if a.case=='legacy':fixture.update({'aw2.best.vento.1.race.0.1.100.100.100.100.100.100.100':'61.2','aw2.slide':'2','alpineworld.lesson.v1':'1','alpineworld.technique.v1':'{"ski":270,"board":0}','alpineworld.saga.v1':'{"step":1,"at":"button","stage":"brief","floor":0,"tiers":{"box":"ok"},"picks":{}}'})
  c.add_init_script("if(location.protocol==='http:'&&!sessionStorage.getItem('fixture')){for(const [k,v] of Object.entries("+json.dumps(fixture)+"))localStorage.setItem(k,v);sessionStorage.setItem('fixture','true')}")
 c.add_init_script("if(location.protocol==='http:')window.entryKeys=Object.keys(localStorage)")
 p=c.new_page();p.set_default_timeout(60000);p.on('pageerror',lambda e:report['pageErrors'].append(str(e)));p.on('response',lambda r:report['missingAssets'].append({'url':r.url.removeprefix(url),'status':r.status}) if r.status>=400 else None)
 def wait(expr,t=160000):p.wait_for_function('()=>'+expr,timeout=t,polling=150)
 def shot(name):p.screenshot(path=str(out/(name+'.jpg')),type='jpeg',quality=82,timeout=120000,animations='allow')
 def go():p.goto(url,wait_until='domcontentloaded',timeout=180000)
 def no_award(tag):
  items=p.evaluate(snap);observe(tag+'-storage',items)
  check(tag+': no lesson, free-ski override or record awarded',not any(k.startswith(('aw2.best.','aw2.top.','aw2.ghost.')) or k in ['alpineworld.lesson.v1','alpineworld.freeski.v1'] for k in items))
  state=json.loads(items.get('alpineworld.saga.v1','{}'));check(tag+': story has not advanced',state.get('step',0)==0 and state.get('stage','brief')=='brief' and not state.get('tiers'))
 def landing():
  p.locator('[data-trailhead=lesson]').wait_for();check('new profile starts empty',p.evaluate('window.entryKeys.length')==0)
 def menu():p.locator('.home').wait_for();p.locator('#loading.faded').wait_for(state='attached');check('three primary home tabs present',p.get_by_role('tab').count()==3)
 def rects():
  return p.locator('[data-trailhead]').evaluate_all("""els=>els.map(el=>{const r=el.getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2,actual=document.elementFromPoint(cx,cy);return {action:el.dataset.trailhead,role:el.tagName,label:el.innerText,visible:r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth,h:r.height,w:r.width,hit:!!(actual&&el.contains(actual))}})""")
 try:
  go()
  if a.case=='welcome':
   landing()
   check('keyboard focus begins on the first-lesson button',p.evaluate("document.activeElement?.dataset.trailhead")=='lesson')
   for target in ['story','menu']:
    p.keyboard.press('Tab');check('Tab reaches '+target,p.evaluate("document.activeElement?.dataset.trailhead")==target)
   p.keyboard.press('Shift+Tab');p.keyboard.press('Shift+Tab')
   for w,h in [(390,844),(844,390),(320,568)]:
    p.set_viewport_size({'width':w,'height':h});p.wait_for_timeout(200);rr=rects();observe(f'welcome-{w}x{h}',rr)
    check(f'{w}x{h}: all choices have actionable 44px targets',len(rr)==3 and all(x['role']=='BUTTON' and x['h']>=44 and x['w']>=44 for x in rr))
    # Native scroll is fine on a short screen, but no clipped/tucked-away choice.
    for x in rr:
     node=p.locator('[data-trailhead="'+x['action']+'"]');node.scroll_into_view_if_needed();u=next(q for q in rects() if q['action']==x['action']);check(f"{w}x{h}: {x['action']} reachable and unobscured",u['visible'] and u['hit'])
    if w in [390,844]:shot('trailhead-'+str(w)+'x'+str(h))
   no_award('no-choice')
  elif a.case=='menu':
   landing();p.locator('[data-trailhead=menu]').tap();menu()
   names=p.get_by_role('tab').all_text_contents();check('original Story / Co-op / Free ski menu intact',[s.strip().lower() for s in names]==['story','co-op','free ski'])
   p.locator('#tab-2').tap();wait("document.querySelector('#tab-2')?.getAttribute('aria-selected')==='true'");check('existing first-lesson free-ski signpost is still in place',p.locator('[data-do=free-open]').is_visible());no_award('main-menu')
   p.reload(wait_until='domcontentloaded',timeout=180000);menu();check('welcome not shown again; selected slide survives reload',not p.locator('[data-trailhead]').count() and p.locator('#tab-2').get_attribute('aria-selected')=='true')
  elif a.case in ['story','reduced']:
   landing();p.locator('[data-trailhead=story]').tap()
   wait("document.querySelector('.cut-skip')||document.querySelector('[data-first-lesson-transcript]')")
   film=p.locator('.cut-skip:visible');had=film.count()>0;observe('film-selected',had)
   if had:film.tap()
   tr=p.locator('[data-first-lesson-transcript]');tr.wait_for()
   if not tr.evaluate('el=>el.open'):tr.locator('summary').tap()
   words=' '.join(tr.inner_text().split());observe('opening-text',words)
   check('original opening lines still present',all(k in words for k in ['Santo Stefano.','See the box? Four poles.','Not before, not after.','Miss it and there’s another one','One’s in the car park.']))
   check('lesson is an explicit reachable choice',p.locator('[data-first-lesson]').count()==1);no_award('after-opening')
  else:
   menu();check('existing profile not sent to welcome',p.locator('[data-trailhead]').count()==0);values=p.evaluate(snap);observe('keys-after',list(values));check('fixture preferences/records preserved byte for byte',all(values.get(k)==v for k,v in fixture.items()))
   if 'aw2.slide' in fixture:check('existing saved Free ski slide restored',p.locator('#tab-2').get_attribute('aria-selected')=='true' and not p.locator('.s-locked').count())
  check('no unhandled errors or external requests',not report['pageErrors'] and not report['externalBlocked']);print(a.case,'PASS',len(report['assertions']),flush=True)
 except Exception:report['error']=traceback.format_exc();print(a.case,report['error'],flush=True);raise
 finally:save();c.close();b.close();srv.shutdown()
