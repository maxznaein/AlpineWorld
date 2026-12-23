#!/usr/bin/env python3
"""Local touch-viewport screen audit. Requires the project's existing Python Playwright
and `node tools/build.mjs --test`. Does not contact online rooms or real services.
Use: AW_CHROMIUM=/path/to/chromium python tools/robot_screens.py --out my-audit
"""
import argparse,base64,json,os,subprocess
from pathlib import Path
from robot import server,local
from playwright.sync_api import sync_playwright
SIZES=[(375,812),(812,375),(1024,1366),(1366,1024),(1600,900)]
INSPECT="""()=>{
 const vis=e=>e&&e.getClientRects().length&&!e.closest('[hidden],[inert],[aria-hidden="true"]')&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
 let roots=[document.querySelector('.photo-tools'),document.querySelector('body>div:has(>label input[aria-label=\"Photo zoom\"])'),document.querySelector('dialog[open]'),document.querySelector('#phone.open'),document.querySelector('.rp-overlay'),document.querySelector('#pop'),document.querySelector('#view')];
 const root=roots.find(e=>vis(e)&&e.childElementCount)||document.body, label=e=>e.dataset.do||e.dataset.rp||e.getAttribute('aria-label')||e.id||e.textContent.trim().slice(0,42)||e.tagName;
 const issues=[],small=[],scrolls=new Set(),initiallyClipped=[];let count=0;
 const clipped=e=>{let r=e.getBoundingClientRect(),t=0,l=0,b=innerHeight,h=innerWidth;
 for(let a=e.parentElement;a;a=a.parentElement){const s=getComputedStyle(a),q=a.getBoundingClientRect();if(/auto|hidden|clip|scroll/.test(s.overflowX)){l=Math.max(l,q.left);h=Math.min(h,q.right)}if(/auto|hidden|clip|scroll/.test(s.overflowY)){t=Math.max(t,q.top);b=Math.min(b,q.bottom)}}
 return r.bottom>b+1||r.top<t-1||r.right>h+1||r.left<l-1};
 const scroll=(e,axis,edge)=>{for(let a=e.parentElement;a;a=a.parentElement){const s=getComputedStyle(a),p=axis==='x'?'Width':'Height', r=a.getBoundingClientRect();
 if(/auto|scroll/.test(s[axis==='x'?'overflowX':'overflowY'])&&a['scroll'+p]>a['client'+p]+1&&(edge===undefined||edge<(axis==='x'?r.left:r.top)||edge>(axis==='x'?r.right:r.bottom))){scrolls.add(a.id||a.className);return true}}return false};
 for(const e of root.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,a[href],[role="button"]')){
 if(!vis(e)||getComputedStyle(e).opacity==='0'&&e.type!=='file')continue;
 const r=e.getBoundingClientRect(),b=label(e),x=r.left+r.width/2,y=r.top+r.height/2;count++;
 if(clipped(e))initiallyClipped.push(b);
 if(Math.min(r.width,r.height)<43.99)issues.push(['small',b,Math.round(r.width),Math.round(r.height)]);
 if(x<0||x>=innerWidth||y<0||y>=innerHeight){if((x<0||x>=innerWidth)&&!scroll(e,'x',x)||(y<0||y>=innerHeight)&&!scroll(e,'y',y))issues.push(['off',b]);continue}
 const other=document.elementFromPoint(x,y)?.closest('button,input,select,textarea,summary,a,[role=button]');
 if(other&&other!==e&&!e.contains(other)&&!other.contains(e)&&!scroll(e,'y',y)&&!scroll(e,'x',x))issues.push(['covered',b,label(other)]);
 if(e.scrollWidth>e.clientWidth+2&&e.clientWidth>1&&e.tagName==='BUTTON')issues.push(['clip',b,Math.round(e.scrollWidth-e.clientWidth)]);
 }
 for(const e of root.querySelectorAll('button span,button small,p,li,dt,label,small')){
 if(vis(e)&&e.textContent.trim()&&parseFloat(getComputedStyle(e).fontSize)<11)small.push([e.textContent.trim().slice(0,36),getComputedStyle(e).fontSize]);}
 return {screen:testGame.screen,dialog:root.id||root.className,heading:[...root.querySelectorAll('h1,h2,h3,legend')].filter(vis).slice(0,3).map(a=>a.innerText),touch:matchMedia('(pointer:coarse)').matches,
 count,issues,initiallyClipped,
 pane: (()=>{const q=root.querySelector('.dir-rows,.ph-screen,.modal.scroll,.course-list');return q?{width:q.clientWidth,height:q.clientHeight,scrollHeight:q.scrollHeight}:null})(),
 navOverflow: document.documentElement.scrollWidth>innerWidth+1,
 smallText:small.slice(0,18),scrollContainers:[...scrolls],routes:root.querySelectorAll('[data-do^="route:"]').length,rideMap:!!root.querySelector('[data-ride-nav]')};}"""
def main(opts):
 out=Path(opts.out);out.mkdir(exist_ok=True,parents=True)
 if (out/('done-'+opts.group+'.json')).exists():raise SystemExit('Group already completed; use a new directory to repeat')
 failures=[];images=[]
 with server() as srv,sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('AW_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-background-networking'])
  c=browser.new_context(has_touch=True,reduced_motion='reduce',viewport={'width':375,'height':812},device_scale_factor=1,service_workers='block')
  c.route('**/*',lambda r:r.continue_() if local(r.request.url,srv.server_port) else r.abort())
  c.add_init_script("""window.requestAnimationFrame=()=>1;window.WebSocket=class{constructor(){throw Error('Offline screen audit')}};const LocalRTC=window.RTCPeerConnection;window.RTCPeerConnection=class extends LocalRTC {constructor(config,...rest){super({...config,iceServers:[]},...rest)}};
    localStorage.setItem('aw2.settings','{"quality":"eco","auto":false,"boardhelp":true}');""")
  p=c.new_page();p.set_default_timeout(9000)
  is_fixture=opts.group.startswith('fixtures')
  if is_fixture:
   # Reuse the real shell & CSS/fonts without loading a 3-D world for isolated
   # modal cards. No screenshot here is described as an end-to-end playthrough.
   import re
   template=re.sub(r'<script\b[^>]*>.*?</script>','',srv.shell.decode(),flags=re.S|re.I)
   p.route('**/cards',lambda r:r.fulfill(content_type='text/html',body=template))
   p.goto('http://127.0.0.1:%d/cards'%srv.server_port,wait_until='domcontentloaded')
   p.evaluate("""()=>{window.testGame={ready:true,screen:'layout fixture'};window.robot={};document.querySelector('#loading')?.remove();document.querySelector('#game')?.remove();document.querySelector('#pop').hidden=false}""")
  else:p.goto('http://127.0.0.1:%d/robot'%srv.server_port,wait_until='domcontentloaded',timeout=90000)
  def wait(expr='true'):p.wait_for_function('()=>window.testGame?.ready && !!window.robot && ('+expr+')',polling=40,timeout=14000)
  def cmd(word):p.evaluate('s=>testGame.action(s)',word);wait()
  def js(code):return p.evaluate(code)
  wait(); p.evaluate('document.fonts.ready.then(()=>true)')
  cdp=c.new_cdp_session(p)
  # Real 3D viewport, held at an economical render size. CSS/touch dimensions
  # are still the exact physical layout requested, independent of canvas ratio.
  if not is_fixture:p.evaluate("testGame.world.renderer.setPixelRatio(0.4)")
  compare=Path(opts.compare_css).read_text(encoding='utf8') if opts.compare_css else None
  def freeze(tag):
   p.evaluate("s=>{document.getElementById('screen-audit-css')?.remove();if(s){const e=document.createElement('style');e.id='screen-audit-css';e.textContent=s;document.head.append(e)}}",compare if tag=='after' else None)
   p.evaluate("before=>{const b=document.querySelector('.pano-find');if(b)b.hidden=before}",tag=='before')
  def capture(title,recipe=(),expect='true',sel=None):
   print('Open',title,flush=True)
   try:
    for step in recipe:
     if step.startswith('js:'):js(step[3:])
     elif step.startswith('key:'):p.keyboard.press(step[4:])
     else:cmd(step)
    wait(expect)
    if sel:p.locator(sel).first.wait_for(state='visible',timeout=4500)
    if opts.only and title not in opts.only.split(','):return
    p.set_viewport_size({'width':560,'height':370})
    # Paint the live game once per waypoint, keeping its GPU buffer small whilst
    # the full DOM goes through every requested CSS viewport at native scale.
    js("""()=>{const g=testGame,w=g.world;if(!w?.rider)return;
       g.redraw();g.frame(performance.now());}""")
    for w,h in SIZES:
     p.set_viewport_size({'width':w,'height':h})
     for version in (('after',) if opts.after else ('before','after') if compare else ('current',)):
      freeze(version)
      row=p.evaluate(INSPECT);row.update(title=title,width=w,height=h,version=version)
      # Layout is measured at the actual CSS viewport; only the capture is downsampled.
      q=cdp.send('Page.captureScreenshot',{'format':'jpeg','quality':74,'captureBeyondViewport':False,'clip':{'x':0,'y':0,'width':w,'height':h,'scale':min(1,630/max(w,h))}})
      tag=f'{version}_{title}_{w}x{h}.jpg';(out/tag).write_bytes(base64.b64decode(q['data']));images.append(tag)
      with (out/'audit.jsonl').open('a') as f:f.write(json.dumps(row,ensure_ascii=False)+'\n')
    freeze('before')
    print('OK',title,flush=True)
   except Exception as e:
    failures.append({'title':title,'reason':str(e)[:650]});print('MISS',title,str(e)[:180],flush=True)
    (out/('unreached-'+opts.group+'.json')).write_text(json.dumps(failures,indent=2))
  def close():cmd('close')
  def back():
   js("""()=>{const g=testGame;g.film.stop();g.phone.close();for(let i=0;i<4&&g.screen==='menu'&&g.dialogs.length;i++)g.action('close');if(g.screen!=='menu')g.action('quit')}""");wait()
  if opts.group in ('home',):
   for i,name in enumerate(['Story-home','Coop-home','Free-ski-locked','Open-world-locked']):
    capture(name,['slide:'+str(i)],sel='.home')
   capture('Free-ski-home',['free-open','slide:2'],sel='.home')
  if opts.group in ('menus','progress'):
   for name,k in {'menus':[('How-to-play','help'),('Credits','credits'),('Settings','options'),('Lift-pass','pass'),('Forecast','forecast'),('Records','records')],'progress':[('Leaderboards','boards'),('Workshop','studio'),('Winter-atlas','story'),('Winter-career','career'),('Restart-winter','restart-career'),('Friend-entry','friend-open')]}[opts.group]:
    capture(name,[k],sel='#pop:not([hidden])');back()
  if opts.group in ('maps',):
   capture('Editor',['edit'],sel='.editor');capture('Editor-face',['portrait'],sel='.editor');back()
   capture('Map-12-pistes',['map','pick:15'],"document.querySelectorAll('.course[data-do^=\"route:\"]').length===12")
   capture('Piste-directory',['piste-find:map'],sel='dialog[open]')
   if p.locator('.piste-directory [data-choice]').count()==12:
    p.locator('.piste-directory [data-choice]').first.focus();p.keyboard.press('ArrowDown')
    # This is a baseline-JS visual comparison. The shipped keyboard patch
    # is exercised separately with a freshly built candidate.
    p.locator('.piste-directory [data-choice]').last.click()
    wait("document.querySelector('.course[aria-pressed=true]').dataset.do==='route:11'")
    capture('Twelfth-piste',[],sel='.course[aria-pressed=true]')
   else:p.keyboard.press('Escape')
   back()
  if opts.group.startswith('fixtures'):
   fixtures=json.loads(subprocess.check_output(['node','tools/robot_screen_cards.mjs'],cwd=Path(__file__).resolve().parents[1],text=True))['fixtures']
   page=int(opts.group[len('fixtures'):])-1 if opts.group!='fixtures-all' else None
   for title,record in (list(fixtures.items())[page*5:page*5+5] if page is not None else fixtures.items()):
    p.evaluate("""v=>{const el=document.querySelector(v.host||'#pop');el.hidden=false;el.innerHTML=v.html;document.querySelector('#view').inert=el.id!=='view';
      if(v.screen) document.body.dataset.screen=v.screen;
      for(const img of el.querySelectorAll('[data-photo]'))img.src=window.ALPINE_ASSETS?.[img.dataset.photo]||'./assets/'+img.dataset.photo;
    }""",record)
    capture('Fixture-'+title,[],sel=(record.get('host') or '#pop')+' > :first-child')
  if opts.group=='expanded':
   cmd('map');cmd('pick:15')
   capture('Expanded-paper-map',["js:()=>document.querySelector('[data-expand-paper]').click()"],sel='.map-folio-open')
   freeze('after');p.locator('.pano-find').click();capture('Expanded-map-directory',[],sel='dialog.piste-directory[open]')
   rows=p.locator('.dir-rows [data-choice]')
   if rows.count()==12:
    freeze('after')
    rows.first.focus();p.keyboard.press('ArrowDown');actual=p.evaluate('document.activeElement.dataset.choice')
    (out/'directory-key.json').write_text(json.dumps({'downAt1600':actual,'expected':'15,2','pass':actual=='15,2'}))
    rows.last.click();wait("document.querySelector('.course[aria-pressed=true]').dataset.do==='route:11'")
  if opts.group=='boards':
   cmd('boards')
   for title,action,sel in [('Highest-jump','bd:tab:jump','.bd-scope'),('Combined-jump-board','bd:scope:all','.bd-scope'),('Leaderboard-name','bd:edit:1','#bd-name')]:
    capture(title,[action],sel=sel)
   back();capture('Records-name',['name'],sel='.name-dialog')
  if opts.group=='calls':
   cmd('start');wait("testGame.screen==='ride'")
   capture('Incoming-call',["js:()=>testGame.phone.ring('dad')"],sel='.ph-call')
   capture('Talking-to-Dad',['phone:answer'],sel='.ph-call')
   cmd('phone:hangup');capture('Call-history',['phone:app:calls'],sel='.ph-at-calls')
  if opts.group=='trials':
   cmd('open');wait("testGame.screen==='ride' && testGame.trials?.sites?.length")
   def stage():
    return js("""()=>{const t=testGame.trials,s=t.sites[0],r=testGame.r,c=testGame.course;Object.assign(r,{...s.start,y:c.heightAt(s.start.x,s.start.d),ground:c.heightAt(s.start.x,s.start.d),speed:0,contact:true,crash:0});c.follow(r);let n=performance.now();for(let i=0;i<10;i++)testGame.frame(n+i*20);return !!document.querySelector('.trail-card')}""")
   stage();capture('Challenge-brief',[],sel='.trail-card:not([hidden])')
   cmd('trial-leave');cmd('phone:open:map')
   capture('Tarnholt-with-signs',[],sel='#phone.open [data-ride-nav]')
   capture('Expanded-Tarnholt',['trial-map'],sel='.trial-map-modal')
  if opts.group=='roam':
   js("localStorage.setItem('alpineworld.roam.v1','1')");cmd('roam')
   wait("testGame.screen==='ride' && !!testGame.roamStations")
   capture('Free-roam',[],sel='.play')
   reached=js("()=>{for(let i=0;i<70;i++){if(robot.rideSlice(12).atBase)return true}return false}")
   if reached:
    capture('Free-roam-base',['roam-station'],sel='.roam-base')
    capture('End-of-day',['roam-end'],sel='#pop:not([hidden])')
  if opts.group=='cost':
   cmd('open');wait("testGame.course.open && testGame.screen==='ride'");cmd('phone:open:map')
   results=[]
   for quality in ('eco','ultra'):
    cmd('quality:'+quality)
    # One JS turn, one world/camera and identical shadow refresh policy.
    # This excludes asynchronous streaming, skier motion and clock-driven LOD
    # as confounders, and records repeats in both orders.
    measured=p.evaluate("""css=>{const w=testGame.world,ren=w.renderer,style=document.createElement('style');document.head.append(style);
      function draw(){if(ren.shadowMap.enabled)ren.shadowMap.needsUpdate=true;ren.render(w.scene,w.camera);const r=ren.info.render;return [r.calls,r.triangles]}
      draw();draw();const a={before:[],after:[]};
      for(const v of ['before','after','after','before','before','after']){style.textContent=v==='after'?css:'';document.body.getBoundingClientRect();a[v].push(draw())}
      style.remove();return {samples:a,rung:w.rung}}""",compare or '')
    for v,vals in measured['samples'].items():
     results.append({'quality':quality,'version':v,'samples':vals,'draws':vals[-1][0],'triangles':vals[-1][1],'rung':measured['rung']})
   (out/'renderer.json').write_text(json.dumps(results,indent=2))
  if opts.group=='story':
   capture('Story-brief',['book:vento'],sel='.career')
   capture('Story-job',['job'],"testGame.screen==='ride'")
   capture('Story-debrief',["js:()=>testGame.simulateJob()"],"testGame.screen==='finish'",sel='.results')
  if opts.group=='friends':
   cmd('slide:1')
   capture('Friend-front',['friend-open'],sel='.friend-form')
   capture('Friend-invite-text',['friend-manual-join'],sel='textarea')
   cmd('friend-open');capture('Friend-code-error',['friend-code-join'],sel='dialog[open]')
  if opts.group in ('ride',):
   capture('Ride',['start'],"testGame.screen==='ride'");capture('Paused',['pause'],sel='#pop:not([hidden])');cmd('resume')
   capture('Photo-mode',['pause','snapshot'],sel='[aria-label="Photo zoom"]');js("()=>(document.querySelector('[data-ps=close]') || document.querySelector('[aria-label=\"Photo zoom\"]').parentElement.parentElement.querySelector('button')).click()");cmd('resume')
   capture('Run-complete',["js:()=>testGame.simulateJob()"],"testGame.screen==='finish'",'.results')
   capture('Replay',["js:()=>document.querySelector('.rp-watch')?.click()"],sel='[data-rp="exit"]')
   js("()=>document.querySelector('[data-rp=exit]')?.click()")
   capture('Lift-boarding',['lift'],"testGame.screen==='lift'");back()
  if opts.group in ('phone','handset'):
   if opts.group=='phone':
    capture('Tarnholt',['open'],"testGame.screen==='ride' && testGame.course.open")
    capture('Phone-home',['phone:open:home'],sel='#phone.open')
   else:
    cmd('start');cmd('phone:open:home')
   for app in (['map','music','weather','stats'] if opts.group=='phone' else ['camera','photos','settings','messages','calls']):
    capture('Phone-'+app,['phone:app:'+app],sel='.ph-at-'+app)
   if opts.group=='handset':capture('Phone-call',['phone:call:dad'],sel='.ph-call')
   cmd('phone:close')
  (out/('unreached-'+opts.group+'.json')).write_text(json.dumps(failures,indent=2))
  print('Complete:',len(images),'captures;',len(failures),'states unverified',flush=True)
  (out/('done-'+opts.group+'.json')).write_text(json.dumps({'captures':len(images),'unreached':failures},indent=2))
  browser.close()
if __name__=='__main__':
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--out',required=True);ap.add_argument('--after',action='store_true',help='Recapture only final styled evidence');ap.add_argument('--only',help='Restrict photos to these comma-separated screen names (still takes navigation steps)');ap.add_argument('--compare-css',help='Audit against a CSS patch in the same running game and pose; do not build it into the baseline HTML');ap.add_argument('--group',choices=['home','menus','progress','maps','ride','phone','story','friends','roam','cost','handset','trials','boards','calls','expanded','fixtures-all']+['fixtures'+str(i) for i in range(1,16)],required=True);main(ap.parse_args())
