"""A2 local native two-window test. No internet, accounts or live meeting point.
Use --before and --after local project roots built with node tools/build.mjs --test,
--phase before|mismatch|piste|open, and --out evidence. Uses installed Playwright,
aiohttp, Chromium and tools/robot_friends.py. A2 leaves game and user saves alone.
"""
import argparse,asyncio,contextlib,threading,json,time,sys,base64,traceback
from pathlib import Path
from functools import partial
from urllib.parse import urlsplit
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from aiohttp import web,WSMsgType
from playwright.sync_api import sync_playwright

@contextlib.contextmanager
def relay(events):
 loop=asyncio.new_event_loop();ready=threading.Event();ports=[];conns={}
 async def handle(req):
  ws=web.WebSocketResponse(max_msg_size=23000);await ws.prepare(req);uid=req.query.get('id','')
  if req.query.get('key')!='peerjs' or not uid.startswith('alpineworld-f4-'):await ws.close();return ws
  if uid in conns:await ws.send_json({'type':'ID-TAKEN'});await ws.close();return ws
  conns[uid]=ws;events.append('OPEN');await ws.send_json({'type':'OPEN'})
  try:
   async for msg in ws:
    if msg.type!=WSMsgType.TEXT:break
    p=json.loads(msg.data);kind=p.get('type');dst=p.get('dst')
    if kind=='HEARTBEAT':continue
    if kind not in ('OFFER','ANSWER','CANDIDATE','LEAVE'):continue
    events.append(kind)
    if dst in conns:await conns[dst].send_json(dict(type=kind,src=uid,dst=dst,payload=p.get('payload')))
    elif kind=='OFFER':await ws.send_json(dict(type='EXPIRE',src=dst,dst=uid))
  finally:
   if conns.get(uid) is ws:conns.pop(uid)
  return ws
 async def serve():
  app=web.Application();app.router.add_get('/peerjs',handle);runner=web.AppRunner(app);await runner.setup();s=web.TCPSite(runner,'127.0.0.1',0);await s.start();ports.append(s._server.sockets[0].getsockname()[1]);ready.set();return runner
 def run():
  asyncio.set_event_loop(loop);runner=loop.run_until_complete(serve())
  try:loop.run_forever()
  finally:loop.run_until_complete(runner.cleanup());loop.close()
 t=threading.Thread(target=run,daemon=True);t.start()
 if not ready.wait(6):raise RuntimeError('Loopback relay failed')
 try:yield ports[0]
 finally:loop.call_soon_threadsafe(loop.stop);t.join(2)

@contextlib.contextmanager
def static(root):
 base=root.resolve()/'test-build';assert (base/'index.html').is_file(),base
 class Handler(SimpleHTTPRequestHandler):
  def log_message(self,*args):pass
 with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(base))) as srv:
  t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
  try:yield srv.server_port
  finally:srv.shutdown();t.join(2)

def wait(p,s,timeout=25000):p.wait_for_function('()=>('+s+')',timeout=timeout,polling=100)
def push(p,sel):
 e=p.locator(sel+':visible').first;e.wait_for(state='visible',timeout=16000)
 e.evaluate("b=>{if(b.disabled)throw Error('Disabled '+b.outerHTML); b.click()}")
def click(p,s):push(p,'[data-do="'+s+'"]')
def frames(p,n=1,quiet=False):
 p.evaluate("""([n,q])=>{const g=testGame,w=g.world,b=w.renderer.render;if(q)w.renderer.render=()=>{};try{window.qt=Math.max(performance.now(),window.qt||0);for(let i=0;i<n;i++){window.qt+=40;g.frame(qt)}}finally{w.renderer.render=b}}""",[n,quiet])
def stage(p,x,d):
 return p.evaluate("""([x,d])=>{const g=testGame,c=g.course,r=g.r;
 if(typeof x==='string'){const group={};for(let n=-450;n<=450;n+=2){const q=c.nearest(n,d);if(q.q&&q.edge<0&&(!group[q.q.name]||q.edge<group[q.q.name].edge))group[q.q.name]={x:n,edge:q.edge}}const a=Object.values(group).sort((a,b)=>a.x-b.x);if(a.length<2)throw Error('Fewer than two pistes');x=a[x==='left'?0:a.length-1].x}
 Object.assign(r,{x,d,time:r.time+.1,y:c.heightAt(x,d),ground:c.heightAt(x,d),speed:0,contact:true,jump:0,down:0});c.follow?.(r);
 return {x:r.x,d:r.d,piste:c.name}}""",[x,d])
def measure(p):
 return p.evaluate("""()=>{const g=testGame,w=g.world,r=w.renderer,c=w.camera,y=g.course.heightAt(0,0);
 c.position.set(0,y+3,7);c.lookAt(0,y+1,-5);c.updateMatrixWorld();w.time=8;const draw=()=>{r.render(w.scene,c);return [r.info.render.calls,r.info.render.triangles]};
 const visible=[...(w.others?.values()||[])].filter(m=>m.root.visible);const on=draw();for(const m of visible)m.root.visible=false;const withoutPeer=draw();for(const m of visible)m.root.visible=true;draw();
 return {on,withoutPeer,visiblePeers:visible.length,rung:w.rung,quality:w.quality,width:r.domElement.width,height:r.domElement.height}}""")
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--before',type=Path,required=True);parser.add_argument('--after',type=Path,required=True);parser.add_argument('--phase',choices=['before','mismatch','piste','open'],required=True);parser.add_argument('--out',type=Path,required=True);parser.add_argument('--chromium',default='/usr/bin/chromium');a=parser.parse_args()
 sys.path.insert(0,str(a.after.resolve()/'tools'));from robot_friends import local_ice
 out=a.out.resolve();out.mkdir(parents=True,exist_ok=True);res={'phase':a.phase,'checks':[],'metrics':{},'signaling':[],'errors':[]}
 def save():(out/(a.phase+'.json')).write_text(json.dumps(res,indent=2))
 def ok(b,k,v=None):
  if not b:raise AssertionError((k,v))
  res['checks'].append([k,v]);save();print('PASS',k,v or '',flush=True)
 def shot(p,k):
  if (out/(k+'.jpg')).exists() and k.startswith('after-'):return
  s=p.context.new_cdp_session(p)
  try:data=s.send('Page.captureScreenshot',{'format':'jpeg','quality':72})['data']
  finally:s.detach()
  (out/(k+'.jpg')).write_bytes(base64.b64decode(data));print('PHOTO',k,flush=True)
  if k.startswith('after-'):
   html=p.evaluate('''()=>Array.from(document.querySelectorAll('.friend-round-picker,.open-friend-dock,.trial-card,.trail-card,.atlas')).filter(e=>e.offsetWidth&&e.offsetHeight).map(e=>{const cp=e.cloneNode(true);cp.querySelectorAll('input,textarea,.aw-friend-ticket').forEach(n=>n.remove());return cp.outerHTML.slice(0,16000)}).join('\n')'''.replace(".join('\n')",".join(' ')"))
   if html:
    u=out/'evidence-ui';u.mkdir(exist_ok=True);(u/(k+'.html')).write_text(html)
 with contextlib.ExitStack() as st:
  old=st.enter_context(static(a.before));new=st.enter_context(static(a.after));port=st.enter_context(relay(res['signaling']));ice=st.enter_context(local_ice());pw=st.enter_context(sync_playwright());browser=pw.chromium.launch(executable_path=a.chromium,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-background-networking','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--force-webrtc-ip-handling-policy=default','--no-sandbox']);st.callback(browser.close)
  def page(build,tier,label):
   w,h=(700,480) if tier=='ultra' else (375,640);ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=tier=='eco',reduced_motion='reduce',service_workers='block');ctx.set_default_timeout(16000)
   def route(r):
    u=urlsplit(r.request.url)
    if u.scheme in ('data','blob','about') or u.hostname=='127.0.0.1' and u.port==build:r.continue_()
    else:res['errors'].append('unexpected origin '+str(u.hostname));r.abort()
   ctx.route('**/*',route)
   ctx.add_init_script("""window.requestAnimationFrame=()=>1;window.qpcs=[];const WS=window.WebSocket,RTC=window.RTCPeerConnection;window.WebSocket=class extends WS{constructor(url,...r){let u=new URL(url);if(u.hostname!=='0.peerjs.com'||u.pathname!=='/peerjs')throw Error('Unexpected signal host');super('ws://127.0.0.1:PORT'+u.pathname+u.search,...r)}};window.RTCPeerConnection=class extends RTC{constructor(o){super({...o,iceServers:[{urls:'stun:127.0.0.1:ICE'}]});qpcs.push(this)}};localStorage.setItem('aw2.settings',JSON.stringify({quality:'TIER',auto:false,sound:false,v29:true,learn:false}));""".replace('PORT',str(port)).replace('ICE',str(ice)).replace('TIER',tier))
   p=ctx.new_page();p.on('pageerror',lambda e:res['errors'].append(label+': '+str(e)))
   print('BOOT',label,flush=True);p.goto(f'http://127.0.0.1:{build}/index.html',wait_until='domcontentloaded',timeout=120000);wait(p,'window.testGame?.ready&&testGame.world?.rider',120000);return p
  def landing(p,name):
   click(p,'slide:1');click(p,'friend-open');p.locator('#friend-alias').fill(name)
  def host(p):
   click(p,'friend-code-host');p.wait_for_selector('.aw-friend-ticket',timeout=22000);code=p.locator('.aw-friend-ticket').inner_text().strip();ok(len(code)==6,'Host got six-character code');return code
  def done(p):
   if p.locator('[data-code-action=done]').is_visible():push(p,'[data-code-action=done]')
  def join(h,g,code,mismatch=False):
   g.locator('#friend-short-code').fill(code);click(g,'friend-code-join');push(h,'[data-code-action=allow]')
   if mismatch:
    wait(g,"/update your game|same .*version|different .*version/i.test(document.body.innerText)");ok(not g.evaluate('!!testGame.session?.room?.starts'),'Mismatch explained before ride');shot(g,'after-mismatch');return
   for p in (h,g):wait(p,'testGame.session?.room?.players.length===2&&qpcs.some(pc=>pc.connectionState==="connected")',35000)
   done(h);ok(True,'Short code, knock, admit, two native RTC seats')
  def launch(h,g):
   click(g,'ready');wait(h,'testGame.session.room.players.every(p=>p.ready)');click(h,'launch')
   for p in (h,g):wait(p,"testGame.ready&&testGame.screen==='ride'&&testGame.r",120000)
   for p in (h,g):wait(p,'testGame.session.remaining()<=0');frames(p,3,True)
  try:
   if a.phase=='before':
    for tier in ('eco','ultra'):
     p=page(old,tier,'baseline-'+tier)
     if tier=='eco':
      landing(p,'CedarHost');host(p);done(p);click(p,'room-next-piste');opts=p.locator('[data-friend-pick=mountain] option').all_text_contents();ok('Tarnholt' not in opts,'Original picker lacks Tarnholt',opts)
      p.locator('[data-friend-pick=mountain]').select_option('12');ok(p.locator('[data-friend-pick=piste] option').count()==7,'Original Isvel offers only seven pistes');shot(p,'before-picker-eco');p.context.close();p=page(old,tier,'solo-'+tier)
     p.evaluate("testGame.action('open')");wait(p,"testGame.ready&&testGame.course?.open&&testGame.screen==='ride'",120000);frames(p);res['metrics']['baseline-solo-'+tier]=measure(p);shot(p,'before-tarnholt-solo-'+tier);save();p.context.close()
   else:
    h=page(new,'ultra' if a.phase=='open' else 'eco','host');landing(h,'CedarHost');code=host(h)
    g=page(old if a.phase=='mismatch' else new,'eco','guest');landing(g,'FirGuest');join(h,g,code,a.phase=='mismatch')
    if a.phase=='piste':
     click(h,'room-next-piste')
     for n in range(12,16):
      h.locator('[data-friend-pick=mountain]').select_option(str(n));rows=h.locator('[data-friend-pick=piste] option').all_text_contents();ok(len(rows)==12,'All twelve visible on mountain '+str(n),rows[-5:])
     h.locator('[data-friend-pick=piste]').select_option('11');push(h,'[data-friend-pick=submit]')
     for p in (h,g):wait(p,'testGame.session.room.course.n===15&&testGame.session.room.course.r===11')
     launch(h,g);ok(all(p.evaluate('testGame.course.mountain===15&&testGame.course.route===11') for p in (h,g)),'Two riders start the last new Sereclast piste');shot(g,'after-new-piste')
    elif a.phase=='open':
     click(h,'room-next-piste');h.locator('[data-friend-pick=mountain]').select_option('tarnholt');shot(h,'after-tarnholt-picker');push(h,'[data-friend-pick=submit]')
     for p in (h,g):wait(p,'!!testGame.session.room.course.open')
     shot(h,'after-tarnholt-lobby');launch(h,g)
     ok(all(p.evaluate('!!testGame.course.open') for p in (h,g)),'Both loaded Tarnholt')
     for i,p in enumerate((h,g)):stage(p,i*2,0)
     for p in (h,g):wait(p,'testGame.session.room.players.every(x=>x.pose)')
     for p,tier in ((h,'ultra'),(g,'eco')):frames(p);res['metrics']['friend-'+tier]=measure(p);shot(p,'after-tarnholt-'+tier);save()
     open_features(h,g,ok,shot,res,save,a.after.resolve())
   ok(not res['errors'],'No uncaught browser errors or external requests',res['errors']);res['passed']=True
  except BaseException as e:
   res['failure']=str(e);print('FAIL',repr(e),flush=True)
   for ci,ctx in enumerate(browser.contexts):
    for pi,p in enumerate(ctx.pages):
     try:shot(p,'debug-'+a.phase+'-'+str(ci)+'-'+str(pi))
     except Exception:pass
     try:print('PAGE',p.evaluate("()=>({screen:window.testGame?.screen,course:window.testGame?.course?.name,dialog:document.body.innerText.slice(-900),toast:document.querySelector('#toast')?.textContent})"),flush=True)
     except Exception:pass
   raise
  finally:save()


def open_features(h,g,ok,shot,res,save,root):
 import subprocess,math
 # For deterministic branch coverage stage the riders on the actual two outer
 # pistes in one cross-section. Movement from there uses game input, live room
 # telemetry, peer model interpolation, real map presentation and click handlers.
 marks=[stage(h,'left',1050),stage(g,'right',1050)]
 ok(marks[0]['piste']!=marks[1]['piste'] and abs(marks[0]['x']-marks[1]['x'])>100,'Two independent named pistes',marks)
 for p in (h,g):
  p.keyboard.down('ArrowUp');frames(p,25,True);p.keyboard.up('ArrowUp');frames(p)
  wait(p,"testGame.session.room.players.every(x=>x.pose&&x.pose[2]>1030)",12000)
 ok(all(p.evaluate('testGame.r.d>1050||testGame.r.speed>0') for p in (h,g)),'Both ski under their own input after staging')
 click(g,'phone');click(g,'phone:app:map');frames(g)
 g.locator('[data-friend-dot]').first.wait_for(state='attached',timeout=5500)
 dot=g.locator('[data-friend-dot]').first;ok(dot.get_attribute('cx') is not None or dot.get_attribute('transform') is not None,'Friend has a positioned marker on the actual phone map');ok(dot.locator('title').text_content()=='CedarHost','Phone map marker names the other rider');shot(g,'after-peer-phone-map');click(g,'phone:close')
 before=g.evaluate('testGame.r.x');peer=h.evaluate('({x:testGame.r.x,d:testGame.r.d})')
 push(g,'[data-do^="room-catch-up:"]');wait(g,'Math.abs(testGame.r.x-('+json.dumps(peer['x'])+'))<12')
 ok(abs(g.evaluate('testGame.r.x')-before)>75,'One HUD press catches up across the mountain')
 landing=g.evaluate('''()=>{const r=testGame.r,c=testGame.course;return {x:r.x,d:r.d,y:r.y,snow:c.heightAt(r.x,r.d),solids:(c.solids||[]).filter(o=>Math.abs(o.x-r.x)<=o.R+1&&Math.abs(o.d-r.d)<=o.R+1).map(o=>Object.fromEntries(Object.entries(o).filter(([k,v])=>typeof v==='number'||typeof v==='string')))}}''')
 hits=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {contact} from './src/solids.js';import fs from 'node:fs';const p=JSON.parse(fs.readFileSync(0,'utf8'));console.log(JSON.stringify(p.solids.filter(o=>contact(o,p.x,p.d,.7)).map(o=>o.kind)))"],input=json.dumps(landing).encode(),cwd=root))
 ok(not hits and abs(landing['y']-landing['snow'])<.1,'Regroup landing is on local snow and clear of colliders',{'hits':hits,'heightError':abs(landing['y']-landing['snow'])})
 for p in (h,g):frames(p,3,True)
 for p in (h,g):wait(p,"testGame.session.room.players.every(x=>x.pose)&&Math.abs(testGame.session.room.players[0].pose[1]-testGame.session.room.players[1].pose[1])<20")
 frames(h);frames(g);ok(h.evaluate('testGame.world.others?.size===1'),'Rendered peer model after catch-up');shot(h,'after-catch-up-ultra')
 pole=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {challengeSites} from './src/tarnholt-challenges.js';const site=challengeSites()[0];console.log(JSON.stringify({id:site.id,name:site.name,start:site.start}))"],cwd=root))
 # Physically at a start pole, not a developer call into the invitation action.
 stage(h,pole['start']['x'],pole['start']['d']);frames(h,6,True);frames(h)
 inv=h.locator('[data-do="trial-invite"]:visible');inv.wait_for(state='visible',timeout=9000);wait(h,'testGame.session.room.players.some(p=>p.slot===testGame.session.room.self&&p.pose&&Math.hypot(p.pose[1]-testGame.r.x,p.pose[2]-testGame.r.d)<5)')
 inv.evaluate('e=>e.click()');push(g,'[data-do="pole-join"]')
 for p in (h,g):wait(p,'testGame.session.room.pole?.joined.length>=2 && testGame.session.room.pole.go>0')
 poles=[p.evaluate('testGame.session.room.pole') for p in (h,g)]
 ok(poles[0]==poles[1] and poles[0]['id']==pole['id'],'Same invitation ID, accepted seats and shared start clock',{'id':pole['id'],'n':len(poles[0]['joined'])})
 
 for p in (h,g):
  for i in range(12):
   frames(p,2,True)
   if p.evaluate("document.body.innerText.includes("+json.dumps(pole['name'])+")"):break
   time.sleep(.15)
  ok(p.evaluate("document.body.innerText.includes("+json.dumps(pole['name'])+")"),'Same named challenge on '+('host' if p==h else 'guest'),pole['name'])
  frames(p)
 shot(g,'after-shared-challenge-eco');shot(h,'after-shared-challenge-ultra')
 for p in (h,g):wait(p,'Date.now()+testGame.session.clock>='+str(poles[0]['go']));frames(p,10,True)
 for p in (h,g):p.keyboard.down('ArrowUp');frames(p,36,True);p.keyboard.up('ArrowUp');frames(p)
 for p in (h,g):ok(not p.locator('[data-do="trial-invite"]:visible').count() and p.locator('[data-do="trial-leave"]:visible').count()==1,'Push-off enters challenge instead of leaving the armed card')
 ok(all(p.evaluate('testGame.r.speed>0||testGame.r.d>'+str(pole['start']['d']+1)) for p in (h,g)),'Both can push off after shared challenge')
if __name__=='__main__':main()

