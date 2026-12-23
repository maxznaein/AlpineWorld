"""D8 local two-profile regression. Uses the real game and stock robot entry/physics.
CHROMIUM=/path/to/chromium python tools/robot-d8-ghost.py GAME_ROOT before|after desktop|phone OUTPUT
No accounts, remote server or personal data. Only the two disposable browser contexts see the test run.
"""
import argparse, functools, http.server, json, os, pathlib, subprocess, threading
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser(); ap.add_argument('root',type=pathlib.Path); ap.add_argument('stage',choices=('before','after')); ap.add_argument('device',choices=('desktop','phone')); ap.add_argument('output',type=pathlib.Path); a=ap.parse_args()
root=a.root.resolve(); out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
after=a.stage=='after'; mobile=a.device=='phone'; w,h=(390,844) if mobile else (1366,768); quality='high' if mobile else 'ultra'; tag=a.stage+'-'+a.device
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root);css='\n'.join((root/'src'/(f+'.css')).read_text() for f in ['style','phone','resort'])
html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/local-test.js"></script>').encode()
class Local(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path in ['/','/local-test.js']:
   page=self.path=='/';body=html if page else js;self.send_response(200);self.send_header('Content-Type','text/html' if page else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
  else:super().do_GET()
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Local,directory=str(root/'public')));threading.Thread(target=s.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(s.server_port)+'/'
report={'stage':a.stage,'device':a.device,'viewport':[w,h],'quality':quality,'checks':[],'errors':[],'shader_errors':[]}
def ok(v,name):
 if not v:raise AssertionError(name)
 report['checks'].append(name);print('PASS:',name,flush=True)
def snap(p,n):p.screenshot(path=str(out/(tag+'-'+n+'.jpg')),type='jpeg',quality=86,timeout=60000)
def ready(p):p.wait_for_function("window.testGame?.ready && testGame.world?.rider && testGame.screen",timeout=120000,polling=200)
def btn(p,act):
 sel='[data-do="'+act+'"]:visible'
 front=p.locator('#pop:visible '+sel)
 return front.first if front.count() else p.locator(sel).first
def press(loc):
 loc.scroll_into_view_if_needed();(loc.tap if mobile else loc.click)()
def click(p,act):press(btn(p,act))
def home(p):
 ready(p);p.locator('#tab-2').click()
 if btn(p,'free-open').count():click(p,'free-open')
def observer_pick(p,board):
 p.evaluate("b=>robot.pick(0,0,'downhill',b)",board)
 p.wait_for_function("testGame.ready&&testGame.screen==='ride'",timeout=120000,polling=200)
def roll(p,board):
 observer_pick(p,board)
 ok(p.evaluate("testGame.course.mode==='downhill'&&testGame.r.board==="+json.dumps(board)),'Player started timed Suncrest '+('snowboard' if board else 'ski')+' run')
 result=p.evaluate("()=>{let x=robot.rideSlice(600);return {ended:x.ended,issues:x.issues,result:testGame.r.result,traceLength:testGame.r.trace.length}}")
 report.setdefault('recorded',result);ok(result['ended'] and not result['issues'] and result['traceLength']>10 and result['result']>0,'Unmodified fixed-step player physics finished a genuine ranked run')
 ok(p.evaluate("testGame.screen==='finish'") and 'Personal best' in p.locator('body').inner_text(),'Results screen announces personal best')
 return result
def personal(p):return p.evaluate("()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>/^aw2\\.(best\\.|ghost\\.|ghosts$)/.test(k)))")
def create(b,board,recipient=False):
 c=b.new_context(viewport={'width':w,'height':h},has_touch=mobile,accept_downloads=True,service_workers='block')
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith(('data:','blob:')) else r.abort())
 settings={'quality':quality,'auto':False,'boardhelp':True,'sound':False,'v29':True}
 if recipient:settings.update(assist=True,gentle=False,quickup=True,learn=False)
 c.add_init_script("if(!localStorage.getItem('aw2.settings')){localStorage.setItem('aw2.settings',JSON.stringify("+json.dumps(settings)+"));localStorage.setItem('aw2.player',JSON.stringify({board:"+json.dumps(board)+",mode:'downhill'}));}window.requestAnimationFrame=()=>1")
 p=c.new_page();p.set_default_timeout(20000);p.set_default_navigation_timeout(120000);p.on('pageerror',lambda e:report['errors'].append(str(e)));p.on('console',lambda m:report['shader_errors'].append(m.text[:200]) if m.type=='error' and ('shader' in m.text.lower() or 'THREE.' in m.text) else None);p.goto(url,wait_until='domcontentloaded');home(p);return c,p
def run(b):
 c,p=create(b,mobile)
 ok(p.evaluate('testGame.world.quality')==quality,'Selected graphics quality active')
 snap(p,'menu')
 rr=roll(p,mobile);pb=personal(p)
 ok(len(pb)>=2,'Personal ghost and ranked best written by actual finish')
 if not after:
  snap(p,'finish')
  ok(not p.get_by_text('Export best ghost',exact=False).count(),'Baseline has no friend ghost export on finish')
  return
 run_candidate(b,c,p,pb,rr)
def run_candidate(b,c,p,pb,rr):
 snap(p,'finish')
 click(p,'ghost-cabin')
 fg=lambda page,k:page.locator('[data-fg="'+k+'"]').first
 export=fg(p,'export')
 ok(export.is_enabled(),'Ranked donor personal best is available for export from results')
 with p.expect_download() as dl:press(export)
 item=dl.value
 data=pathlib.Path(item.path()).read_bytes();g=json.loads(data);spec=g['spec']
 ok(len(data)<384*1024 and g['format']=='alpineworld.friend-ghost' and g['version']==1,'Native browser download is a bounded versioned JSON file')
 ok(set(g)=={'format','version','spec','result','trace'} and not {'room','code','name','username','account','token','profile','look'}.intersection(spec),'File contains only course, equipment, settings, official result and the trace')
 ok(spec['board']==mobile and spec['mode']=='downhill' and len(g['trace'])==rr['traceLength'] and all(len(row)==5 for row in g['trace']) and abs(g['result']-rr['result'])<.001,'Export matches donor equipment, time and actual recorded fixed-step path')
 report['file']={'bytes':len(data),'points':len(g['trace']),'result':g['result'],'name':item.suggested_filename,'spec':spec}
 ok(personal(p)==pb,'Export left donor score and legacy ghost untouched')
 # An independent recipient deliberately begins on the OPPOSITE equipment.
 c2,q=create(b,not mobile,recipient=True)
 ok(personal(q)=={} and q.evaluate('testGame.player.board')!=mobile,'Recipient is an independent save with opposite equipment and no records')
 recipient_rr=roll(q,not mobile);recipient_prior=personal(q)
 ok(bool(recipient_prior),'Recipient begins with an independently earned personal record')
 q.reload(wait_until='domcontentloaded');home(q)
 def cabin_home():
  click(q,'records');click(q,'ghost-cabin')
 def import_bytes(blob,name='friend.awghost.json'):
  fg(q,'import').set_input_files({'name':name,'mimeType':'application/json','buffer':blob})
 def store():return q.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.endsWith('friend-ghost.import.v1')))")
 cabin_home()
 import_bytes(b'{"unfinished":')
 q.wait_for_function("document.querySelector('[data-fg=status]').textContent.includes('not a compatible')",polling=100)
 ok(not store(),'Malformed file cannot create an imported race')
 import_bytes(data)
 q.wait_for_function("Object.keys(localStorage).some(k=>k.endsWith('friend-ghost.import.v1'))",polling=100)
 ok(fg(q,'race').is_enabled(),'Recipient can import and opt into donor ghost')
 retained=store()
 invalid=dict(g);invalid['spec']={**spec,'length':spec['length']+1}
 import_bytes(json.dumps(invalid,separators=(',',':')).encode(),'mismatched.json');q.wait_for_function("document.querySelector('[data-fg=status]').textContent.includes('not a compatible')",polling=100)
 ok(store()==retained,'Wrong course length is rejected without replacing the good imported run')
 import_bytes(b' '*((384*1024)+1),'oversize.json');q.wait_for_function("document.querySelector('[data-fg=status]').textContent.includes('too large')",polling=100)
 ok(store()==retained,'Oversize file is rejected without replacing the good imported run')
 ok(personal(q)==recipient_prior,'Imported time and trace did not become recipient personal best')
 q.reload(wait_until='domcontentloaded');home(q);cabin_home()
 ok(store()==retained and fg(q,'race').is_enabled(),'Imported race survived reload on recipient')
 report['cabinLayout']=q.evaluate("""()=>{const d=document.querySelector('.fg-cabin'),r=d.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,overflowsX:d.scrollWidth>d.clientWidth+2,viewport:innerWidth}}""")
 box=report['cabinLayout'];ok(box['left']>=0 and box['right']<=box['viewport']+1 and not box['overflowsX'],'Cabin fits viewport width without clipped horizontal controls')
 snap(q,'friend-cabin')
 # The stock camera and physics render the spectator; only idle frames between
 # checks are skipped (SwiftShader). No injection of scores, traces or poses.
 press(fg(q,'race'))
 q.wait_for_function("testGame.ready && testGame.screen==='ride'&&testGame.world?.pace?.length",timeout=120000,polling=100)
 loaded=q.evaluate("""()=>{const c=testGame.course,r=testGame.r;return {board:r.board,mountain:c.mountain,route:c.route,mode:c.mode,seed:c.seed,length:c.length,tuning:c.tuning,day:c.dayKey||'',heroBoard:testGame.world.rider.board,opponentBoard:testGame.world.shade.board,tech:r.tech,trace:testGame.world.pace.length}}""")
 report['loaded']=loaded
 ok(all(loaded[k]==spec[k] for k in ['board','mountain','route','mode','seed','length','tuning','day']) and loaded['trace']==len(g['trace']),'Race adopts exact donor course, tune, conditions, mode and equipment')
 ok(loaded['heroBoard']==spec['board']==loaded['opponentBoard'] and loaded['tech']==spec['tech'],'Physical and rendered gear for both riders and the technique level match the ticket')
 ok(q.locator('[data-friend-pace]').count()>0,'During the race the HUD identifies the friend pace')
 q.evaluate("robot.rideSlice(7)")
 # Brake with real input after the donor and recipient ski in step; they
 # separate enough to see both riders. Inputs feed the game's real frame loop.
 if mobile:
  br=q.locator('[data-hold=brake]:visible').last.bounding_box();touch=c2.new_cdp_session(q)
  touch.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':br['x']+br['width']/2,'y':br['y']+br['height']/2,'radiusX':3,'radiusY':3}]})
 else:q.keyboard.down('ArrowDown')
 ok(q.evaluate('testGame.controls.input.brake'),'Real '+('touch brake' if mobile else 'keyboard brake')+' input reaches the rider')
 for _ in range(4):
  seen=q.evaluate("""()=>{const x=testGame,w=x.world,r=x.r;let clock=window._d8clock||performance.now();const render=w.frame;try{w.frame=()=>{};for(let i=0;i<24;i++)x.frame(clock+=80)}finally{w.frame=render}x.frame(clock+=60);window._d8clock=clock;return !!w.shade?.root.visible}""")
  if seen:break
 if mobile:touch.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});touch.detach()
 else:q.keyboard.up('ArrowDown')
 world=q.evaluate("""()=>{const w=testGame.world,o=w.shade?.root,m=[];o?.traverse(x=>{if(x.material)m.push([x.material.transparent,x.material.depthWrite,x.material.opacity,x.castShadow])});return {visible:!!o?.visible,materials:m.length,translucent:m.length>0&&m.every(x=>x[0]&&!x[1]&&x[2]<1&&!x[3]),distinct:w.shade!==w.rider,draws:w.renderer.info.render.calls,time:testGame.r.time,pace:document.querySelector('[data-friend-pace]')?.textContent}}""")
 report['render']=world
 ok(world['visible'] and world['translucent'] and world['distinct'] and world['draws']>0,'Live rendered friend is a distinct translucent non-shadowing spectator')
 snap(q,'friend-race')
 done=q.evaluate("()=>{const u=robot.rideSlice(600);return {ended:u.ended,issues:u.issues,result:testGame.r.result}}")
 ok(done['ended'] and not done['issues'],'Recipient finished the race using actual downhill physics')
 line=q.locator('[data-friend-finish]');ok(line.count()>0 and line.is_visible(),'Finish shows a distinct visible friend comparison')
 report['comparison']={'ui':line.inner_text(),'you':done['result'],'friend':g['result'],'delta':done['result']-g['result']}
 delta=done['result']-g['result'];verdict='A dead heat!' if abs(delta)<.005 else f"{abs(delta):.2f} s "+('ahead' if delta<0 else 'behind')
 ok(verdict in line.inner_text(),'Final friend verdict has the correct signed official race-time difference')
 snap(q,'friend-finish')
 own_after=personal(q)
 ok(own_after==recipient_prior and personal(p)==pb,'Race preserves pre-existing recipient personal best and donor records')
 click(q,'ghost-cabin')
 q.once('dialog',lambda d:d.accept())
 press(fg(q,'forget'))
 q.wait_for_function("!Object.keys(localStorage).some(k=>k.endsWith('friend-ghost.import.v1'))",polling=100)
 ok(personal(q)==own_after,'Forgetting imported friend does not remove personal best')
 q.reload(wait_until='domcontentloaded');home(q);cabin_home()
 ok(not store() and personal(q)==own_after,'Forget and recipient personal best survive a reload')
 ok(q.evaluate('testGame.player.board')!=mobile and q.evaluate('({a:testGame.player.prefs.assist,g:testGame.player.prefs.gentle,q:testGame.player.prefs.quickup,l:testGame.player.prefs.learn})')==dict(a=True,g=False,q=True,l=False),'Recipient normal equipment and race preferences restored')
 p.reload(wait_until='domcontentloaded');home(p);click(p,'records');click(p,'ghost-cabin')
 ok(fg(p,'export').is_enabled() and personal(p)==pb,'Original donor can still export their own best after reload')
 c2.close()

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None,headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 try:
  run(b);ok(not report['errors'] and not report['shader_errors'],'No uncaught page or shader errors');report['passed']=True
 except Exception as e:report['failure']=str(e);report['passed']=False;raise
 finally:b.close();s.shutdown();s.server_close();(out/(tag+'.json')).write_text(json.dumps(report,indent=2)+'\n')
