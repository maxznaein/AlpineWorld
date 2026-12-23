"""D5 local end-to-end regression: real game's test bundle with Chromium/SwiftShader.
Usage: CHROMIUM=/path/to/chromium python calendar-browser.py /path/to/AlpineWorld before|after desktop|phone OUTPUT
Uses loopback only. Local pristine browser profiles; no access to real player information.
"""
import argparse, functools, http.server, json, os, pathlib, subprocess, threading
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('root',type=pathlib.Path);ap.add_argument('stage',choices=['before','after']);ap.add_argument('device',choices=['desktop','phone']);ap.add_argument('output',type=pathlib.Path);ap.add_argument('--field-medal',action='store_true');args=ap.parse_args()
root=args.root.resolve();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
mobile=args.device=='phone';tag=('field' if args.field_medal else args.stage)+'-'+args.device;after=args.stage=='after';w,h=(390,844) if mobile else (1366,768);quality='high' if mobile else 'ultra'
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
 def ready():p.wait_for_function("window.testGame?.ready && testGame.world?.rider && testGame.screen",timeout=120000,polling=200)
 def btn(act):return p.locator('[data-do="'+act+'"]:visible').first
 def click(act):
  b=btn(act);b.scroll_into_view_if_needed();(b.tap if mobile else b.click)()
 def freehome():
  ready();p.locator('#tab-2').click()
 def frame(n=1):p.evaluate("n=>{let t=Math.max(performance.now(),window.robotT||0);for(let i=1;i<=n;i++)testGame.frame(t+i*100);window.robotT=t+n*100}",n)
 def observe():return p.evaluate("()=>({quality:testGame.world.quality,rung:testGame.world.rung,equipment:testGame.player.board?'snowboard':'skis',screen:testGame.screen})")
 p.goto(url,wait_until='domcontentloaded');freehome()
 ok(btn('free-open').count()>0,'Fresh player sees original Free ski gate')
 report['start']=observe();ok(report['start']['quality']==quality,'Requested graphics quality is active')
 if after:btn('mountain-calendar').scroll_into_view_if_needed()
 snap(p,'home')
 ok(bool(btn('mountain-calendar').count())==after,'Daily/weekly entry '+('present on first visit' if after else 'absent in baseline'))
 if not after:return
 def ledger():click('mountain-calendar');p.locator('#calendar-area').wait_for();p.locator('[data-calendar-card=daily]').wait_for()
 def cards():return {name:p.locator('[data-calendar-card='+name+']').inner_text() for name in ['daily','weekly']}
 def area(id):
  p.locator('#calendar-area').select_option(id)
  p.wait_for_function("id=>document.querySelector('#calendar-area')?.value===id",arg=id,polling=150)
 def ui_w():return p.locator('#calendar-area').evaluate("""el=>{let d=el.closest('[role=dialog], dialog, .modal')||document.body;let s=el.getBoundingClientRect();return {body:document.documentElement.scrollWidth,width:innerWidth,dialog:d.scrollWidth,dialogW:d.clientWidth,selector:s.width,left:s.left,right:s.right}}""")
 ledger();opts=p.locator('#calendar-area option').evaluate_all('xs=>xs.map(x=>({id:x.value,name:x.textContent.trim()}))')
 ok(len(opts)==17 and len({x['id'] for x in opts})==17,'All 16 mountains and Tarnholt selectable')
 if args.field_medal:
  area('tarnholt')
  ok('Gentle Giant' in cards()['daily'],"Calendar's December 30 Tarnholt rotation names Gentle Giant")
  first=cards()
  click('calendar-ride');p.wait_for_function("testGame.ready&&testGame.screen==='ride'&&testGame.trials?.mode==='armed'",polling=200,timeout=120000)
  # Real keys/axes and frame/physics; skip intermediate GPU presentations to avoid waiting minutes
  # on the headless renderer. This pilot never writes rider/trial scores, position or save data.
  p.keyboard.down('ArrowUp')
  pilot=p.evaluate("""() => {
   const g=testGame,w=g.world,e=w.frame,site=g.trials.site,held=new Set();let t=performance.now(),ticks=0;
   const key=(name,down)=>{if(down===held.has(name))return;if(down)held.add(name);else held.delete(name);window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key:name,code:name,bubbles:true,cancelable:true}));};
   try{w.frame=()=>{};
    for(;ticks<3800 && !g.trials.result && g.trials.site;ticks++){
     let r=g.r,n=Math.max(4,Math.min(20,r.speed*.85+2)),aim=site.path(r.d+n).x,desired=Math.atan2(aim-r.x,n);
     let steer=desired-r.yaw;key('ArrowLeft',steer<-.12);key('ArrowRight',steer>.12);g.frame(t+=80);
    }
   }finally{for(const k of [...held])key(k,false);w.frame=e;}window.robotT=t;
   return {ticks,mode:g.trials.mode,result:g.trials.result,progress:g.trials.progress,s:g.trials.site?.name,d:g.r.d,x:g.r.x,start:site.start,end:site.end,falls:g.r.falls};
  }""")
  p.keyboard.up('ArrowUp');report['fieldpilot']=pilot;ok(pilot.get('result',{}).get('medal') in ['bronze','silver','gold'],'Real Tarnholt physics pilot earns a field medal');frame();snap(p,'result')
  p.reload(wait_until='domcontentloaded');freehome();ledger();area('tarnholt');earned=cards();report['earned']=earned
  ok(earned['daily']!=first['daily'] and earned['weekly']!=first['weekly'],'Actual field medal stamps both Tarnholt periods and survives reload');snap(p,'earned');return
 combinations=[]
 for o in opts:
  area(o['id']);pair=cards()
  if not pair['daily'].strip() or not pair['weekly'].strip():raise AssertionError(o)
  combinations.append({'area':o['name'],'daily':pair['daily'],'weekly':pair['weekly']})
 report['areas']=combinations
 ok(True,'Daily and weekly cards rendered on every mountain')
 selected=opts[0];area(selected['id']);first=cards();report['initial_cards']=first
 ok(all(all(k in t.lower() for k in ['bronze','silver','gold']) for t in first.values()),'Both cards explain all three medals')
 metrics=ui_w();report['layout']=metrics
 ok(metrics['right']<=w+1 and metrics['left']>=-1 and metrics['dialog']<=metrics['dialogW']+2,'Calendar fits viewport horizontally')
 positions=p.evaluate("""() => {const r=e=>e.getBoundingClientRect();return {head:r(document.querySelector('.mc-head')).bottom,select:r(document.querySelector('#calendar-area')).top,cards:[...document.querySelectorAll('[data-calendar-card]')].map(c=>[r(c).top,r(c.querySelector('header')).top,r(c.querySelector('header')).bottom,r(c.querySelector('h3')).top])}}""")
 report['positions']=positions
 ok(positions['head']<=positions['select']+1 and all(a<=b+1 and c<=d+1 for a,b,c,d in positions['cards']),'Masthead clears selector and each card header stays above its own title')
 snap(p,'calendar')
 click('calendar-ride');p.wait_for_function("testGame.ready && testGame.screen==='ride'",polling=200,timeout=120000);frame(2)
 course=p.evaluate("()=>({mountain:testGame.course.m.name,name:testGame.course.name,route:testGame.course.route,mode:testGame.course.mode,board:testGame.r.board,open:!!testGame.course.open})");report['ride']=course
 ok(course['mountain']==selected['name'] and course['name'].casefold() in first['daily'].casefold(),'Ride daily launches advertised mountain and piste')
 ok(course['board']==mobile,'Calendar respects selected skis or snowboard')
 snap(p,'daily-ride')
 # Existing stock observer uses real player, piste, fixed-step physics, and game's end() handling.
 result=p.evaluate("testGame.simulateJob().ended")
 ok(result and p.evaluate("testGame.screen==='finish'"),'Real fixed-step run reaches result through existing observer')
 p.locator('[data-calendar-summary]').wait_for(timeout=20000);report['summary']=p.locator('[data-calendar-summary]').inner_text()
 ok(bool(report['summary'].strip()),'Result screen displays calendar outcome');snap(p,'finish')
 ledger();area(selected['id']);second=cards();report['earned_cards']=second
 ok(second['daily']!=first['daily'],'Daily progress changed after qualified finish')
 ok(second['weekly']!=first['weekly'],'Weekly progress changed after qualified finish');snap(p,'earned')
 p.reload(wait_until='domcontentloaded');freehome();ledger();area(selected['id'])
 ok(cards()==second,'Earned daily and weekly cards survive reload')
 area('tarnholt');tarn=cards();report['tarnholt_cards']=tarn;snap(p,'tarnholt-calendar')
 click('calendar-ride');p.wait_for_function("testGame.ready&&testGame.screen==='ride'&&testGame.course.open",polling=200,timeout=120000);frame(2)
 report['tarnholt']=p.evaluate("()=>({course:testGame.course.name,site:testGame.trials?.site?.id,title:testGame.trials?.site?.name,mode:testGame.trials?.mode})")
 ok(bool(report['tarnholt']['site']),'Tarnholt daily starts at a real field trial')
 snap(p,'tarnholt-ride')
 # Push with a real key and let the normal physics start the attempt. No score is injected.
 p.keyboard.down('ArrowUp');frame(8);p.keyboard.up('ArrowUp')
 ok(p.evaluate("testGame.trials?.mode==='running'"),'Push-off control starts the armed field attempt')
 # Return before finishing: a start and a push-off must not stamp either card.
 p.reload(wait_until='domcontentloaded');freehome();ledger();area('tarnholt')
 ok(cards()==tarn,'Abandoning a field ride before a medal awards nothing')
 # Exercise the actual noticeboard at subsequent local-clock UTC boundaries.
 area(selected['id']);p.evaluate("sessionStorage.setItem('test.utc','2026-12-23T12:00:00Z')")
 p.reload(wait_until='domcontentloaded');freehome();ledger();area(selected['id']);tomorrow=cards()
 daily_rank=p.locator('[data-calendar-card=daily] header span').inner_text()
 ok(daily_rank=='No medal yet' and tomorrow['daily']!=second['daily'],'Next UTC day starts a new unearned daily')
 ok(tomorrow['weekly']==second['weekly'],'Midweek day change preserves the weekly')
 p.evaluate("sessionStorage.setItem('test.utc','2026-12-28T00:01:00Z')")
 p.reload(wait_until='domcontentloaded');freehome();ledger();area(selected['id']);next_week=cards()
 ok(p.locator('[data-calendar-card=weekly] header span').inner_text()=='No medal yet' and next_week['weekly']!=second['weekly'],'Monday UTC starts a fresh unearned weekly')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None,headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 try:
  c=b.new_context(viewport={'width':w,'height':h},has_touch=mobile,service_workers='block');c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith(('data:','blob:')) else r.abort())
  c.add_init_script("if(!localStorage.getItem('aw2.settings')){localStorage.setItem('aw2.settings',JSON.stringify({quality:"+json.dumps(quality)+",auto:false,boardhelp:true,sound:false}));localStorage.setItem('aw2.player',JSON.stringify({board:"+json.dumps(mobile)+"}));}const sourceNow=Date.now.bind(Date);const offsetClock=Date.parse(sessionStorage.getItem('test.utc')||'"+("2026-12-30" if args.field_medal else "2026-12-22")+"T12:00:00Z')-sourceNow(); Date.now=()=>sourceNow()+offsetClock;window.requestAnimationFrame=()=>1")
  p=c.new_page();p.set_default_timeout(20000);p.set_default_navigation_timeout(120000);p.on('pageerror',lambda e:report['errors'].append(str(e)));p.on('console',lambda m:report['shader_errors'].append(m.text[:200]) if m.type=='error' and ('shader' in m.text.lower() or 'THREE.' in m.text) else None);run(p);ok(not report['errors'] and not report['shader_errors'],'No uncaught page or shader errors');report['passed']=True
 except Exception as e:
  report['failure']=str(e);report['passed']=False
  try:report['lastText']=p.locator('body').inner_text()[-1700:];snap(p,'failure')
  except Exception:pass
  raise
 finally:
  b.close();s.shutdown();s.server_close();(out/(tag+'.json')).write_text(json.dumps(report,indent=2)+'\n')

