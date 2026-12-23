"""D3 local two-browser verification. Use --help. Stage positions only; live UI, RTC, host clock and lift frames are not mocked."""
import argparse,pathlib,json,threading,contextlib,functools,http.server,subprocess,sys,time,math
from playwright.sync_api import sync_playwright
P=argparse.ArgumentParser();P.add_argument('--root',type=pathlib.Path,required=True);P.add_argument('--browser',required=True)
P.add_argument('--phase',choices=['before','after'],required=True);P.add_argument('--out',type=pathlib.Path,required=True);P.add_argument('--line',choices=['crest','larch','gondola','drag'],default='crest')
P.add_argument('--redial',action='store_true',help='Drop guest RTC while aboard and verify native reconnection while the ride continues')
a=P.parse_args();root=a.root.resolve();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(root/'tools'))
from robot_friends import local_ice
from robot_tarnholt_friends import relay,click,push,wait,frames
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root)
css='\n'.join((root/'src'/f'{f}.css').read_text() for f in ['style','phone','resort'])
doc=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/qa.js"></script>').encode()
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path not in ['/','/qa.js']:return super().do_GET()
  body=doc if self.path=='/' else js;self.send_response(200);self.send_header('Content-Type','text/html' if self.path=='/' else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
r={'phase':a.phase,'line':a.line,'checks':[],'errors':[],'views':[],'observations':{}}
def save():(out/f'{a.phase}-{a.line}.json').write_text(json.dumps(r,indent=2))
def check(k,b=True):
 if not b:raise AssertionError(k)
 r['checks'].append(k);print('PASS',k,flush=True);save()
def shot(p,label):
 # Capture only live slopes/lift, never invitation material or room codes.
 assert p.evaluate("['lift','ride'].includes(testGame.screen)&&!document.querySelector('.aw-friend-ticket,#friend-in,#friend-out')")
 # Repaint actual scene immediately before readback (SwiftShader clears unpreserved WebGL buffers).
 assert not p.evaluate('c=>document.body.innerText.includes(c)',code)
 frames(p,1);p.screenshot(path=str(out/f'{a.phase}-{a.line}-{label}.jpg'),type='jpeg',quality=84,timeout=60000)
def stage(p,i):
 return p.evaluate("""([id,i])=>{let g=testGame,c=g.course,r=g.r,l=g.world.lift.all.find(x=>x.id===id),[d,x]=l.board;Object.assign(r,{x:x+i*.8,d,y:c.heightAt(x+i*.8,d),ground:c.heightAt(x+i*.8,d),speed:0,jump:0,down:0,crash:null,contact:true,yaw:0,time:r.time+.1});c.follow(r);return {name:l.name,board:l.board,leave:l.leave,near:g.world.lift.near(r)?.lift?.id}}""",[a.line,i])
def shared(p):
 return p.evaluate("""()=>{let q=testGame.session.room.friendLift;return q?{id:q.id,kind:q.kind,line:q.line,liftId:q.liftId,n:q.seats.length,started:q.started,until:q.until}:null}""")
def sample(p):
 # Force a real simulation frame without rasterizing, for close-together pair samples.
 return p.evaluate("""id=>{const g=testGame,w=g.world,s=g.session,renderer=w.renderer,draw=renderer.render;
 const t=Date.now()+s.clock;renderer.render=()=>{};try{window.qt=Math.max(performance.now(),window.qt||0)+40;g.frame(qt)}finally{renderer.render=draw}
 const line=w.lift.all.find(l=>l.id===id),pair=w.scene.getObjectByName('Shared '+(id==='gondola'?'gondola':'chair')+' seats');
 const people=id==='drag'?[...line.view.sharedPulls.values()].map(x=>x.figure):pair.children.filter(x=>x.isGroup).slice(0,2);
 const points=people.map(k=>{k.updateWorldMatrix(true,false);return k.matrixWorld.elements.slice(12,15)}),visible=people.filter(k=>k.visible).length;
 const carrier=id==='drag'?line.view.root.visible:pair.visible;
 return {t,points,visible,own:people.includes(w.rider.root),carrier,delta:id==='crest'||id==='larch'?Math.max(...pair.matrix.elements.map((x,i)=>Math.abs(x-line.view.chairs[0].frame.elements[i]))):null}}""",a.line)
def panel(p):
 return p.locator('.friend-lift-panel').all_text_contents()
res=None
with contextlib.ExitStack() as st:
 srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(root/'public')));t=threading.Thread(target=srv.serve_forever,daemon=True);t.start();st.callback(srv.server_close);st.callback(srv.shutdown)
 url=f'http://127.0.0.1:{srv.server_port}/';events=[];sig=st.enter_context(relay(events));ice=st.enter_context(local_ice())
 pw=st.enter_context(sync_playwright());b=pw.chromium.launch(executable_path=a.browser,headless=True,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-background-networking','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--force-webrtc-ip-handling-policy=default','--no-sandbox']);st.callback(b.close)
 def mk(w,h,q):
  c=b.new_context(viewport={'width':w,'height':h},has_touch=w<600,service_workers='block',device_scale_factor=1)
  c.set_default_timeout(25000)
  c.route('**/*',lambda x:x.continue_() if x.request.url.startswith(url) or x.request.url.startswith(('data:','blob:')) else (r['errors'].append('non-local fetch blocked'),x.abort())[1])
  c.add_init_script("""const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>String(f).includes('Rendering stopped.')?0:raf(f);
  window.qpcs=[];const WS=WebSocket,PC=RTCPeerConnection;window.WebSocket=class extends WS{constructor(url,...rest){const u=new URL(url);if(u.hostname!=='0.peerjs.com'||u.pathname!='/peerjs')throw Error('Unexpected signaling route');super('ws://127.0.0.1:SIG'+u.pathname+u.search,...rest)}};window.RTCPeerConnection=class extends PC{constructor(cfg){super({...cfg,iceServers:[{urls:'stun:127.0.0.1:ICE'}]});qpcs.push(this)}};
  localStorage.setItem('aw2.settings',JSON.stringify({quality:'TIER',auto:false,boardhelp:true,sound:false,v29:true,learn:false}));""".replace('SIG',str(sig)).replace('ICE',str(ice)).replace('TIER',q))
  p=c.new_page();p.on('pageerror',lambda e:r['errors'].append(str(e)));p.goto(url,wait_until='domcontentloaded',timeout=180000);wait(p,'testGame?.ready&&testGame.world?.rider',180000);r['views'].append([w,h,p.evaluate('testGame.world.quality')]);return p
 h=mk(1024,640,'ultra');g=mk(390,844,'eco');pages=[h,g]
 try:
  for p,alias in zip(pages,['Pine','Larch']):
   click(p,'slide:1');click(p,'friend-open');p.locator('#friend-alias').fill(alias)
  click(h,'friend-code-host');h.wait_for_selector('.aw-friend-ticket',timeout=35000);code=h.locator('.aw-friend-ticket').inner_text().strip()
  g.locator('#friend-short-code').fill(code);click(g,'friend-code-join');push(h,'[data-code-action=allow]')
  for p in pages:wait(p,'testGame.session?.room?.players.length===2&&qpcs.some(pc=>pc.connectionState==="connected")',40000)
  if h.locator('[data-code-action=done]').is_visible():push(h,'[data-code-action=done]')
  check('Local native short-code room: host admitted distinct peer over RTC')
  click(h,'room-next-piste');h.locator('[data-friend-pick=mountain]').select_option('tarnholt');push(h,'[data-friend-pick=submit]')
  for p in pages:wait(p,'!!testGame.session.room.course.open')
  click(g,'ready');wait(h,'testGame.session.room.players.every(p=>p.ready)');click(h,'launch')
  for p in pages:wait(p,"testGame.ready&&testGame.screen==='ride'&&testGame.course?.open&&testGame.r",180000)
  for p in pages:wait(p,'testGame.session.remaining()<=0');frames(p,3,True)
  check('Both seats loaded Tarnholt via the real course picker, ready and launch')
  both=[stage(p,i) for i,p in enumerate(pages)];check('Staged two stopped riders at actual named lower station',all(v['near']==a.line for v in both))
  for p in pages:frames(p,2,True)
  d=both[0]['board'][0]
  for p in pages:wait(p,f'testGame.session.room.players.every(x=>x.pose&&Math.abs(x.pose[2]-{d})<3)',20000)
  check('Both host-confirmed live rider poses at boarding area')
  for p in pages:frames(p,1)
  cmd='together-board:'+a.line
  if a.phase=='before':
   check('Baseline offers neither shared ride nor solo lift in this friend room',all(not p.locator('[data-do^="together-board"]:visible').count() and not p.locator('#roam-gondola-control:visible').count() for p in pages))
   shot(h,'desktop-at-station');shot(g,'phone-at-station')
  else:
   for p in pages:
    btn=p.locator('[data-do="'+cmd+'"]');btn.wait_for(state='visible');assert btn.evaluate("b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}"),'Board button covered'
   check('Board button reachable at both viewport sizes')
   if a.line=='gondola':
    check('Village menu hosts the gondola boarding action on both devices',all(p.locator('.roam-base [data-do="'+cmd+'"]').is_visible() for p in pages))
    h.locator('[data-do="'+cmd+'"]').click()
   else:h.keyboard.press('e')
   wait(g,'testGame.session.room.friendLift?.seats.length===1');click(h,'together-cancel')
   for p in pages:wait(p,'!testGame.session.room.friendLift')
   check(('Village button' if a.line=='gondola' else 'Desktop E')+' joins the queue; cancel returns to both stopped skiers')
   click(h,cmd);wait(g,'testGame.session.room.friendLift?.seats.length===1')
   shot(g,'phone-join');g.locator('[data-do="'+cmd+'"]').tap()
   for p in pages:wait(p,"testGame.screen==='lift'&&testGame.session.room.friendLift?.seats.length===2",30000)
   lifts=[shared(p) for p in pages];check('Two seats share the host ride ID and schedule',lifts[0]==lifts[1]);r['observations']['seconds']=(lifts[0]['until']-lifts[0]['started'])/1000
   if a.redial:
    # Transport impairment only. The app has to redial, admit its own held
    # seat and resume on the original host clock. No state/proofs are injected.
    old=g.evaluate("qpcs.length");g.evaluate("qpcs.filter(pc=>pc.connectionState==='connected').forEach(pc=>pc.close())")
    wait(g,f"qpcs.length>{old}&&qpcs.some(pc=>pc.connectionState==='connected')&&testGame.session?.room?.players.every(p=>p.active)",25000)
    for p in pages:wait(p,"testGame.screen==='lift'&&testGame.session?.room?.friendLift?.seats.length===2&&testGame.session.room.players.every(p=>p.active)",15000)
    check('Native redial reclaims the original seat during this ride with the same host deadline',all(shared(p)==lifts[0] for p in pages))
   # Wall-clock runs normally. The observer advances normal render frames on demand for software-GL resource control.
   while h.evaluate("Date.now()+testGame.session.clock") < (lifts[0]['started']+lifts[0]['until'])/2:time.sleep(.12)
   samples=[sample(p) for p in pages];offset=abs(samples[0]['t']-samples[1]['t'])/1000
   gap=max(math.dist(x,y) for x,y in zip(samples[0]['points'],samples[1]['points']))
   r['observations']['liveScene']={'peerSampleGapMs':round(1000*offset),'maxSkierPositionDifferenceM':round(gap,2),'localSkierAttached':[s['own'] for s in samples],'visibleAvatars':[s['visible'] for s in samples],'nativeChairMatrixError':[s['delta'] for s in samples]}
   check('Both visible real avatars attached to each client’s moving carrier',all(s['own'] and s['visible']==2 and s['carrier'] and s['delta'] in (None,0) for s in samples))
   check('Both scenes place the skiers on the same section of cable',gap<8+offset*140)
   shot(h,'desktop-midride');shot(g,'phone-midride')
   r['observations']['screens']=[p.evaluate("testGame.screen") for p in pages];check('Both clients still riding mid-route',r['observations']['screens']==['lift','lift'])
   wait(h,'Date.now()+testGame.session.clock>=testGame.session.room.friendLift.until',80000)
   for i in range(30):
    for p in pages:frames(p,1,True)
    if all(p.evaluate("testGame.screen==='ride'") for p in pages):break
    time.sleep(.15)
   for p in pages:wait(p,"testGame.screen==='ride'&&!testGame.r.ended",10000)
   exits=[p.evaluate("()=>{let c=testGame.course,r=testGame.r;return [r.x,r.d,r.y-c.heightAt(r.x,r.d)]}") for p in pages]
   r['observations']['exits']=exits
   check('Two distinct summit exits on snow',math.dist(exits[0][:2],exits[1][:2])>.2 and all(math.dist(e[:2],list(reversed(both[0]['leave'])))<10 and abs(e[2])<.3 for e in exits))
   for p in pages:
    p.keyboard.down('ArrowUp');frames(p,20,True);p.keyboard.up('ArrowUp')
   check('Both riders can ski again',all(p.evaluate("testGame.r.speed>0||testGame.controls.input.tuck") for p in pages))
   shot(h,'desktop-ski-away');shot(g,'phone-ski-away')
   # A separate queue on this room is cleared when the other browser disappears.
   for i,p in enumerate(pages):stage(p,i);frames(p,3,True)
   for p in pages:wait(p,f'testGame.session.room.players.every(x=>x.pose&&Math.abs(x.pose[2]-{d})<3)',20000);frames(p,1,True)
   click(h,cmd);wait(g,'testGame.session.room.friendLift?.seats.length===1')
   g.context.close();pages=[h]
   wait(h,'!testGame.session.room.friendLift&&testGame.session.room.players.filter(p=>p.active).length===1',45000)
   frames(h,1,True);check('Peer tab disconnect clears pending queue; remaining client is back on skis',h.evaluate("testGame.screen==='ride'"))
  check('No uncaught page errors or non-local fetches',not r['errors']);r['passed']=True
 finally:
  r['signalingEvents']=sorted(set(events));save()
  if not r.get('passed'):
   print('debug',[(p.evaluate("""()=>{const g=testGame,r=g.r,s=g.session;return [g.screen,[r.x,r.d,r.speed,r.jump,r.contact,r.ended],g.dialogs.length,g.phone.open,!!s?.room?.friendLift,s?.room?.players.map(p=>[p.active,p.pose?.slice(1,3)])]}"""),panel(p)) for p in pages if not p.is_closed()],flush=True)

