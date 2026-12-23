"""E1 local two-browser verification. Use --help. Stage positions only; live UI, RTC, host clock and lift frames are not mocked."""
import argparse,pathlib,json,threading,contextlib,functools,http.server,subprocess,sys,time,math
from playwright.sync_api import sync_playwright
P=argparse.ArgumentParser();P.add_argument('--root',type=pathlib.Path,required=True);P.add_argument('--browser',required=True)
P.add_argument('--direction',choices=['old-host','new-host'],required=True);P.add_argument('--old-root',type=pathlib.Path,required=True);P.add_argument('--out',type=pathlib.Path,required=True)
a=P.parse_args();root=a.root.resolve();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(root/'tools'))
from robot_friends import local_ice
from robot_tarnholt_friends import relay,click,push,wait,frames
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root)
css='\n'.join((root/'src'/f'{f}.css').read_text() for f in ['style','phone','resort'])
doc=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/qa.js"></script>').encode()
oldroot=a.old_root.resolve();oldjs=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=oldroot)
oldcss='\n'.join((oldroot/'src'/f'{f}.css').read_text() for f in ['style','phone','resort'])
olddoc=(oldroot/'index.html').read_text().replace('/* STYLES */',oldcss).replace('<script>/* GAME */</script>','<script src="/old-qa.js"></script>').encode()
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path not in ['/','/old.html','/old-qa.js','/qa.js']:return super().do_GET()
  body={'/':doc,'/qa.js':js,'/old-qa.js':oldjs,'/old.html':olddoc}[self.path];self.send_response(200);self.send_header('Content-Type','text/html' if self.path in ('/','/old.html') else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
r={'direction':a.direction,'checks':[],'errors':[],'views':[],'observations':{}}
def save():(out/f'mixed-{a.direction}.json').write_text(json.dumps(r,indent=2))
def check(k,b=True):
 if not b:raise AssertionError(k)
 r['checks'].append(k);print('PASS',k,flush=True);save()
with contextlib.ExitStack() as st:
 srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(root/'public')));t=threading.Thread(target=srv.serve_forever,daemon=True);t.start();st.callback(srv.server_close);st.callback(srv.shutdown)
 url=f'http://127.0.0.1:{srv.server_port}/';events=[];sig=st.enter_context(relay(events));ice=st.enter_context(local_ice())
 pw=st.enter_context(sync_playwright());b=pw.chromium.launch(executable_path=a.browser,headless=True,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-background-networking','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--force-webrtc-ip-handling-policy=default','--no-sandbox']);st.callback(b.close)
 def mk(w,h,q,old):
  c=b.new_context(viewport={'width':w,'height':h},has_touch=w<600,service_workers='block',device_scale_factor=1)
  c.set_default_timeout(25000)
  c.route('**/*',lambda x:x.continue_() if x.request.url.startswith(url) or x.request.url.startswith(('data:','blob:')) else (r['errors'].append('non-local fetch blocked'),x.abort())[1])
  c.add_init_script("""const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>String(f).includes('Rendering stopped.')?0:raf(f);
  window.qpcs=[];const WS=WebSocket,PC=RTCPeerConnection;window.WebSocket=class extends WS{constructor(url,...rest){const u=new URL(url);if(u.hostname!=='0.peerjs.com'||u.pathname!='/peerjs')throw Error('Unexpected signaling route');super('ws://127.0.0.1:SIG'+u.pathname+u.search,...rest)}};window.RTCPeerConnection=class extends PC{constructor(cfg){super({...cfg,iceServers:[{urls:'stun:127.0.0.1:ICE'}]});qpcs.push(this)}};
  localStorage.setItem('aw2.settings',JSON.stringify({quality:'TIER',auto:false,boardhelp:true,sound:false,v29:true,learn:false}));""".replace('SIG',str(sig)).replace('ICE',str(ice)).replace('TIER',q))
  p=c.new_page();p.on('pageerror',lambda e:r['errors'].append(str(e)));p.goto(url+('old.html' if old else ''),wait_until='domcontentloaded',timeout=180000);wait(p,'testGame?.ready&&testGame.world?.rider',180000);r['views'].append([w,h,p.evaluate('testGame.world.quality')]);return p
 h=mk(1024,640,'ultra',a.direction=='old-host');g=mk(390,844,'eco',a.direction=='new-host');pages=[h,g]
 try:
  for p,alias in zip(pages,['Pine','Larch']):
   click(p,'slide:1');click(p,'friend-open');p.locator('#friend-alias').fill(alias)
  click(h,'friend-code-host');h.wait_for_selector('.aw-friend-ticket',timeout=35000);code=h.locator('.aw-friend-ticket').inner_text().strip()
  g.locator('#friend-short-code').fill(code);click(g,'friend-code-join');push(h,'[data-code-action=allow]')
  wait(g,"/update your game|same .*version|different .*version/i.test(document.body.innerText)")
  wait(h,"/update your game|same .*version|different .*version/i.test(document.querySelector('#toast')?.textContent||'')")
  hostmsg=h.locator('#toast').text_content()
  r['observations']['hostMessage']=hostmsg
  check('Host also reports the version mismatch', 'version' in hostmsg.lower() and 'update' in hostmsg.lower())
  msg=g.locator('.aw-friend-code [role=status]').inner_text()
  r['observations']['guestMessage']=msg
  check('Mismatched guest sees an explicit update / same-version explanation', 'version' in msg.lower() and 'update' in msg.lower())
  check('Guest never entered a room / lift or started a mountain',g.evaluate("!testGame.session?.room?.starts&&!testGame.session?.room?.course?.open&&!['lift','ride'].includes(testGame.screen)"))
  check('Host did not add wrong-version guest',h.evaluate("testGame.session.room.players.length===1"))
  status=g.locator('.aw-friend-code [role=status]'); assert code not in status.inner_text()
  status.screenshot(path=str(out/f'mixed-{a.direction}-status.png'))
  check('No uncaught page errors or non-local fetches',not r['errors']);r['passed']=True
 finally:
  r['signalingEvents']=sorted(set(events));save()
