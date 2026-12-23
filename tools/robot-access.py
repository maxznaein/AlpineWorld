"""D6 controls/accessibility local end-to-end regression: real game's test bundle with Chromium/SwiftShader.
Usage: CHROMIUM=/path/to/chromium python access-browser.py /path/to/AlpineWorld before|after desktop|phone OUTPUT
Uses loopback only. Local pristine browser profiles; no access to real player information.
"""
import argparse, functools, http.server, json, os, pathlib, subprocess, threading
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('root',type=pathlib.Path);ap.add_argument('stage',choices=['before','after']);ap.add_argument('device',choices=['desktop','phone']);ap.add_argument('output',type=pathlib.Path);ap.add_argument('--no-sensor',action='store_true',help='Only exercise a device that supplies no motion readings');ap.add_argument('--field-map',action='store_true',help='Capture the open-mountain map and its five-category key');args=ap.parse_args()
root=args.root.resolve();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
mobile=args.device=='phone';tag=('field' if args.field_map else 'no-sensor' if args.no_sensor else args.stage)+'-'+args.device;after=args.stage=='after';w,h=(390,844) if mobile else (1366,768);quality='high' if mobile else 'ultra'
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root);css='\n'.join((root/'src'/(f+'.css')).read_text() for f in ['style','phone','resort'])
html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/local-test.js"></script>').encode()
class Local(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path in ['/','/local-test.js']:
   page=self.path=='/';body=html if page else js; self.send_response(200);self.send_header('Content-Type','text/html' if page else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
  else:super().do_GET()
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Local,directory=str(root/'public')));threading.Thread(target=s.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(s.server_port)+'/'
report={'stage':args.stage,'device':args.device,'viewport':[w,h],'quality':quality,'checks':[],'errors':[],'shader_errors':[]}
def ok(condition,name):
 if not condition: raise AssertionError(name)
 report['checks'].append(name);print(name,flush=True)
def snap(p,n):p.screenshot(path=str(out/(tag+'-'+n+'.jpg')),quality=88,type='jpeg',timeout=60000)
def run(p):
 def boot():
  p.goto(url,wait_until='domcontentloaded')
  p.wait_for_function("window.testGame?.ready && testGame.world?.rider && testGame.screen==='menu'",timeout=120000,polling=200)
 def btn(key):return p.locator('[data-do="'+key+'"]:visible').first
 def activate(b):
  b.scroll_into_view_if_needed();(b.tap if mobile else b.click)(timeout=15000)
 def act(key):activate(btn(key))
 def free():
  p.locator('#tab-2').click()
  if btn('free-open').count():act('free-open')
 def dimensions():
  return p.evaluate("()=>({w:innerWidth,d:document.documentElement.scrollWidth,h:innerHeight})")
 boot()
 ok(p.evaluate('testGame.world.quality')==quality,'Graphics quality loaded from local preferences')
 act('options')
 if args.field_map:
  act('access')
  for k,v in [('lefty','on'),('mapClarity','on'),('textSize','largest')]:p.locator('[data-access-key="'+k+'"]').select_option(v)
  act('close');act('close');free();act('open')
  p.wait_for_function("testGame.ready && testGame.course?.open && testGame.screen==='ride'",timeout=120000,polling=200)
  p.evaluate("()=>{let t=performance.now();for (let i=0;i<4;i++)testGame.frame(t+i*16.7)}")
  act('phone');act('phone:app:map')
  ok(p.locator('.ride-chart [data-d6-trail]').count()>=12,'Reached actual Tarnholt in-ride network through UI')
  snap(p,'terrain')
  key=p.locator('details.d6-map-key:visible').first;activate(key.locator('summary'))
  key.locator('li').last.evaluate("e=>e.scrollIntoView({block:'end'})")
  ok(key.locator('li').count()==5 and key.evaluate('e=>e.open && !e.closest("[inert]")'),'Expanded field legend has five labelled rows and is interactive')
  snap(p,'legend')
  return
 if args.no_sensor:
  act('access')
  exceptSettings="()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k!=='aw2.settings'))"
  previous=p.evaluate(exceptSettings)
  tilt=p.locator('[data-access-key="tilt"]');tilt.select_option('on')
  p.wait_for_function("""document.querySelector('[data-access-key="tilt"]').value==='off' && !!document.querySelector('#toast.visible')""",timeout=20000,polling=100)
  ok('not available' in p.locator('#toast').inner_text().lower(),'Missing sensor turns tilt off and explains why')
  ok(not p.evaluate("JSON.parse(localStorage.getItem('aw2.settings')).tilt"),'Unavailable tilt is saved off')
  ok(previous==p.evaluate(exceptSettings),'Unavailable tilt does not rewrite player or unrelated records')
  ok('not available' in p.locator('.d6-status').inner_text().lower(),'Missing-sensor reason is announced in the settings status region')
  ok(p.locator('[data-do="access-recenter"]').is_disabled(),'Recenter is disabled when motion is unavailable')
  p.locator('[data-access-key="touchResponse"]').select_option('gentle')
  ok(p.evaluate("JSON.parse(localStorage.getItem('aw2.settings')).touchResponse==='gentle'"),'Touch preferences remain usable without sensor access')
  return
 ctl=p.get_by_role('switch',name='Left-handed controls',exact=True)
 ok(ctl.count()==1,'Existing left-handed option is available')
 ctl.scroll_into_view_if_needed()
 p.wait_for_function("!document.querySelector('#toast.visible')",timeout=20000,polling=120)
 snap(p,'controls')
 if after:access_settings(p,act,activate,btn,dimensions)
 else:act('close')
 free()
 act('map')
 p.locator('#relief svg').first.wait_for(timeout=30000)
 ok(p.locator('.course-list .course').count()==12,'Piste map lists all 12 real routes')
 snap(p,'map')
 if after:access_map_ride(p,act,activate,btn,dimensions)
def access_settings(p,act,activate,btn,dimensions):
 act('access')
 def field(k):return p.locator('[data-access-key="'+k+'"]:visible')
 def choose(k,v):
  e=field(k);e.scroll_into_view_if_needed();e.focus();e.select_option(v)
  ok(field(k).input_value()==v,'Changed '+k+' to '+v)
  ok(field(k).evaluate('e=>e===document.activeElement'),'Selection retained keyboard focus: '+k)
 profile={'keyLayout':'numpad','padLayout':'swap','padZone':'wide','touchResponse':'quick','tiltResponse':'quick','lefty':'on','mapClarity':'on','textSize':'largest'}
 defaults={'keyLayout':'classic','padLayout':'classic','padZone':'normal','touchResponse':'normal','tiltResponse':'normal','lefty':'off','textSize':'standard','mapClarity':'off','tilt':'off','skis':'off','controls':'on'}
 ok(all(field(k).input_value()==v for k,v in defaults.items()),'Migrating a D5 save preserves original default inputs, type and colours')
 fields=p.locator('.d6-access button:enabled, .d6-access select:enabled')
 fields.last.focus();p.keyboard.press('Tab');ok(fields.first.evaluate('e=>e===document.activeElement'),'Tab wraps inside the settings dialog')
 p.keyboard.press('Shift+Tab');ok(fields.last.evaluate('e=>e===document.activeElement'),'Reverse Tab wraps inside the settings dialog')
 originalSize=field('textSize').evaluate("e=>parseFloat(getComputedStyle(e).fontSize)")
 saved=p.evaluate("()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k!=='aw2.settings'))")
 origPrefs=p.evaluate("JSON.parse(localStorage.getItem('aw2.settings'))")
 for k,v in profile.items():choose(k,v)
 untouched=p.evaluate("()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k!=='aw2.settings'))")
 currPrefs=p.evaluate("JSON.parse(localStorage.getItem('aw2.settings'))")
 ok(untouched==saved and all(currPrefs.get(k)==v for k,v in origPrefs.items() if k not in profile),'Access changes leave other saved records and settings untouched')
 size=field('textSize').evaluate("e=>parseFloat(getComputedStyle(e).fontSize)")
 report['text_selection_px']=[originalSize,size]
 ok(size>originalSize,'Largest type actually increases rendered control font size')
 ok(dimensions()['d']<=w+1,'Largest text has no document horizontal overflow')
 ok(p.locator('[role=dialog]:visible').last.evaluate('n=>n.scrollWidth<=n.clientWidth+1'),'Largest text fits settings panel horizontally')
 # Measure all selects, including the ones in the scroll container below the fold.
 ok(p.locator('[data-access-key]:visible').evaluate_all('els=>els.every(e=>{let r=e.getBoundingClientRect();return r.x>=-1&&r.right<=innerWidth+1})'),'All setting selectors remain within screen width')
 p.wait_for_function("!document.querySelector('#toast.visible')",timeout=20000,polling=120)
 field('padLayout').evaluate("e=>e.scrollIntoView({block:'center'})");snap(p,'input-profile')
 field('textSize').evaluate("e=>e.scrollIntoView({block:'center'})");snap(p,'access')
 act('close');ok(btn('access').evaluate('e=>e===document.activeElement'),'Back restores focus to the Access & input entry');act('close')
 p.reload(wait_until='domcontentloaded')
 p.wait_for_function("window.testGame?.ready && testGame.world?.rider && testGame.screen==='menu'",timeout=120000,polling=200)
 ok(p.evaluate("document.documentElement.dataset.mapClarity==='symbols' && document.documentElement.dataset.textSize==='largest'"),'Text and map preferences applied on reload before opening settings')
 act('options');act('access')
 ok(all(field(k).input_value()==v for k,v in profile.items()),'Every changed preference persisted across reload')
 # Real sensor permission is not requested; local Chromium simulation sends temporary synthetic readings.
 p.evaluate("()=>{window.qaTilt=0;window.qaSensor=setInterval(()=>window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta:0,gamma:window.qaTilt})),50)}")
 choose('tilt','on');p.evaluate('window.qaTilt=25');act('access-recenter')
 ok('hold' in p.locator('.d6-status').inner_text().lower(),'Recenter command from home queues a neutral grip')
 act('close');act('close')

def access_map_ride(p,act,activate,btn,dimensions):
 key=p.locator('details.d6-map-key:visible').first
 ok(key.count()==1,'Panorama provides a non-colour trail key')
 ok(p.locator('#relief svg [data-d6-trail]').count()>=12,'Panorama has patterned routes for every piste')
 activate(key.locator('summary'));ok(key.evaluate('e=>e.open'),'Trail key opens with touch or pointer')
 grades=key.inner_text();report['key']=grades
 ok(all(word in grades.lower() for word in ('easy','intermediate','expert','itinerary')),'Grade key labels difficulty in words')
 ok(key.locator('[data-d6-grade]').count()>=5 or p.locator('#relief svg [data-d6-grade]').count()>=5,'Distinct grade marks present on trail diagram or key')
 snap(p,'map-key');activate(key.locator('summary'))
 act('choose');p.wait_for_function("testGame.ready && testGame.screen==='menu'",timeout=90000,polling=200)
 p.locator('#tab-2').click();act('start')
 p.wait_for_function("testGame.ready && testGame.screen==='ride' && testGame.controls",timeout=90000,polling=200)
 p.evaluate("testGame.frame(performance.now()+100);testGame.controls.poll()")
 def inp():return p.evaluate("()=>{let u=testGame.controls.input;return {steer:u.steer,brake:u.brake,tuck:u.tuck,jump:u.jump}}")
 def code(k,down):p.evaluate("(v)=>document.body.dispatchEvent(new KeyboardEvent(v[1]?'keydown':'keyup',{code:v[0],bubbles:true,cancelable:true}))",[k,down])
 code('Numpad4',True);ok(inp()['steer']<-.95,'Numeric keypad steers actual game input left')
 code('Numpad4',False);code('Numpad2',True);ok(inp()['brake'],'Numeric keypad brake engages');code('Numpad2',False)
 code('ArrowRight',True);ok(inp()['steer']>.95,'Arrow fallback retained');code('ArrowRight',False)
 # Home recenter permits a higher neutral grip on the next ride.
 p.wait_for_timeout(650);ok(abs(inp()['steer'])<.1,'Home recenter carries 25-degree neutral grip into next ride')
 p.evaluate('window.qaTilt=43');p.wait_for_timeout(100)
 ok(inp()['steer']>.6,'Synthetic orientation drives live steering')
 p.evaluate('window.qaTilt=25');p.wait_for_timeout(120)
 ok(abs(inp()['steer'])<.1,'Steering returns to centre at initial neutral grip')
 # Trigger actual Recenter from the pause/settings stack, then test displaced neutral.
 p.evaluate('window.qaTilt=24');act('pause');act('options');act('access');act('access-recenter')
 ok('hold' in p.locator('.d6-status').inner_text().lower(),'Recenter control returns an accessible status')
 act('close');act('close');act('resume');p.wait_for_timeout(750)
 ok(abs(inp()['steer'])<.1,'Recenter treats a simulated 24-degree hold as neutral')
 p.evaluate('window.qaTilt=6');p.wait_for_timeout(120)
 ok(inp()['steer']<-.6,'Tilting away from new centre steers the opposite way')
 # Remove sensor for the independent touch/pad tests via a real settings change.
 act('pause');act('options');act('access')
 p.locator('[data-access-key="tilt"]').select_option('off')
 act('close');act('close');act('resume')
 if mobile:
  box=p.locator('.steer-pad:visible').bounding_box();actions=p.locator('.actions:visible').bounding_box()
  ok(box and actions and box['x']>actions['x'],'Left-handed layout mirrors steer/actions in touch HUD')
  cx=box['x']+box['width']/2;cy=box['y']+box['height']/2
  cdp=p.context.new_cdp_session(p)
  cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':cx,'y':cy}]})
  cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':min(cx+50,box['x']+box['width']-2),'y':cy}]})
  ok(inp()['steer']>.2,'Touch drag on mirrored pad steers actual ride');cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  ok(abs(inp()['steer'])<.1,'Touch release removes drag steering')
 snap(p,'ride')
 # The game polls a standard synthetic 17-button pad inside this test-only Chromium profile.
 pad=p.evaluate("""()=>{const ctl=testGame.controls;let btns=Array.from({length:17},()=>({pressed:false,value:0})),g={index:0,connected:true,axes:[0,0],buttons:btns},t=performance.now();
 Object.defineProperty(navigator,'getGamepads',{value:()=>[g],configurable:true});window.dispatchEvent(new Event('gamepadconnected'));ctl.poll(t);
 g.axes[0]=.2;ctl.poll(t+17);let dead=ctl.input.steer;g.axes[0]=.8;ctl.poll(t+34);let active=ctl.input.steer;
 g.axes[0]=0;btns[0].pressed=true;ctl.poll(t+51);const primary={brake:ctl.input.brake,jump:ctl.input.jump};g.connected=false;window.dispatchEvent(new Event('gamepaddisconnected'));ctl.poll(t+68);return {dead,active,primary,clear:ctl.input.brake}}""")
 report['pad']=pad
 ok(abs(pad['dead'])<.01 and pad['active']>.2,'Virtual controller wide deadzone rejects drift and permits deliberate turns')
 ok(pad['primary']['brake'],'Swapped primary controller button brakes')
 ok(not pad['clear'],'Disconnected simulated controller leaves no held brake')
 p.evaluate('clearInterval(window.qaSensor)')
 # Enter same phone map a player opens while actually riding. Inspect its distinct legend.
 act('phone')
 if not btn('phone:app:map').count():
  if btn('phone:home').count():act('phone:home')
 act('phone:app:map')
 ridekey=p.locator('details.d6-map-key:visible').first
 ok(ridekey.count()==1,'On-piste handset map exposes grade key')
 activate(ridekey.locator('summary'));ok(ridekey.evaluate('e=>e.open'),'Handset map key opens')
 snap(p,'ride-map')
 # A fresh game load opens the actual Tarnholt network; no course/state injection.
 p.reload(wait_until='domcontentloaded')
 p.wait_for_function("testGame?.ready && testGame.world?.rider && testGame.screen==='menu'",timeout=120000,polling=200)
 p.locator('#tab-2').click()
 if btn('free-open').count():act('free-open')
 act('open')
 p.wait_for_function("testGame.ready && testGame.course?.open && testGame.screen==='ride'",timeout=90000,polling=200)
 act('phone');act('phone:app:map')
 ok(p.locator('.ride-chart [data-d6-trail]').count()>=12,'Open Tarnholt on-ride map has patterns on all 12 pistes')
 actualkey=p.locator('details.d6-map-key:visible').first
 activate(actualkey.locator('summary'))
 ok(actualkey.evaluate('e=>e.open && !e.closest("[inert]")'),'Open-mountain symbol key is interactive outside decorative map')
 snap(p,'tarnholt-map')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None,headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 try:
  c=b.new_context(viewport={'width':w,'height':h},has_touch=mobile,service_workers='block');c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith(('data:','blob:')) else r.abort())
  c.add_init_script("if(!localStorage.getItem('aw2.settings')){localStorage.setItem('aw2.settings',JSON.stringify({quality:"+json.dumps(quality)+",auto:false,boardhelp:true,sound:false}));localStorage.setItem('aw2.player',JSON.stringify({board:"+json.dumps(mobile)+"}));}window.requestAnimationFrame=()=>1")
  p=c.new_page();p.set_default_timeout(20000);p.set_default_navigation_timeout(120000);p.on('pageerror',lambda e:report['errors'].append(str(e)));p.on('console',lambda m:report['shader_errors'].append(m.text[:200]) if m.type=='error' and ('shader' in m.text.lower() or 'THREE.' in m.text) else None);run(p);ok(not report['errors'] and not report['shader_errors'],'No uncaught page or shader errors');report['passed']=True
 except Exception as e:
  report['failure']=str(e);report['passed']=False
  try:report['lastText']=p.locator('body').inner_text()[-1700:];snap(p,'failure')
  except Exception:pass
  raise
 finally:
  b.close();s.shutdown();s.server_close();(out/(tag+'.json')).write_text(json.dumps(report,indent=2)+'\n')

