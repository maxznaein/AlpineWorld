#!/usr/bin/env python3
"""Local player robot for AlpineWorld. Build with node tools/build.mjs --test first.
python tools/robot.py --quick   |   python tools/robot.py --full --out robot-full
Use the Python Playwright already used by tests/*.py and a local Chromium binary.
There is no game-server dependency; no external room, analytics or uploads.
"""
import argparse, hashlib, json, os, subprocess, sys, time
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parents[1]
GROUPS=('pistes','story','lifts','awkward','friends')

def schedule(catalog,modes,quick=False):
    if quick:
        return [(0,0,'free',False),(len(catalog)-1,len(catalog[-1]['runs'])-1,'free',True)]
    return [(p['n'],r,'free',b) for p in catalog for r in range(len(p['runs'])) for b in (False,True)]+[
        (p['n'],i%len(p['runs']),mode,bool(i%2)) for p in catalog for i,mode in enumerate(modes) if mode!='free']

def local(url,port):
    u=urlsplit(url)
    return u.scheme in ('blob','data','about') or (u.scheme=='http' and u.hostname=='127.0.0.1' and u.port==port)

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path.split('?')[0]=='/robot-bundle.js':
            b=self.server.bundle
            self.send_response(200);self.send_header('Content-Type','application/javascript');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        elif self.path.split('?')[0]=='/robot':
            b=self.server.shell
            self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        else: super().do_GET()

def observed_shell(original):
    # Replace the last inline game script, retaining the exact built CSS/shell/assets.
    b=original.rfind('</script>');previous=original.rfind('</script>',0,b);a=original.find('<script>',previous+9)
    if not (0<=a<b):raise SystemExit('Unrecognised test build shell')
    return original[:a]+'<script src="/robot-bundle.js"></script>'+original[b+9:]

@contextmanager
def server():
    build=ROOT/'test-build'
    if not (build/'index.html').exists():raise SystemExit('Run node tools/build.mjs --test first.')
    original=(build/'index.html').read_text(encoding='utf8')
    injected=observed_shell(original)
    s=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(build)))
    s.shell=injected.encode()
    s.bundle=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=ROOT)
    t=Thread(target=s.serve_forever,daemon=True);t.start()
    try:yield s
    finally:s.shutdown();s.server_close();t.join()

class Bot:
    def __init__(self,browser,port,opts):
        self.browser=browser;self.port=port;self.url=f'http://127.0.0.1:{port}/robot';self.mode=opts.mode;self.quality=opts.quality
        self.out=Path(opts.out).resolve();self.out.mkdir(parents=True,exist_ok=True)
        self.contexts=[];self.results=[];self.findings=[];self.found=set();self.label='boot';self.started=time.monotonic()
        self.opts=opts; self.page=None;self.current=None;self.path=self.out/'report.json';self.complete=False;self.previous=set();self.resuming=False
        self.limits=['Camera checks use terrain and mapped colliders, not pixel-perfect scene intersections.',
                     'Menu choices and simulation are driven in a clean, disposable test profile. No real user save.',
                     'Ride physics run at 120 Hz; camera and UI checks are sampled, not performed on every rendered frame.']
    def resume(self):
        if not self.opts.resume:return
        if not self.path.exists():raise SystemExit('--resume needs an existing report')
        v=json.loads(self.path.read_text(encoding='utf8'))
        expected=[self.mode,self.opts.groups,self.quality,self.opts.mountain,self.build_id,self.opts.width,self.opts.height]
        if expected!=[v.get(k) for k in ['mode','groups','quality','mountain','build','width','height']]:raise SystemExit('Different build or coverage options; choose a new output directory.')
        # Only complete independent piste cases are skipped. Narrative progress is
        # private to a running browser; replay the whole story/lift/friend group.
        self.previous={x['case'] for x in v['cases'] if x.get('status')=='passed' and x.get('result',{}).get('route') is not None}
        self.results=[x for x in v['cases'] if x['case'] in self.previous];self.resuming=True
    def save(self):
        report={'schema':1,'build':getattr(self,'build_id',''),'width':getattr(self.opts,'width',None),'height':getattr(self.opts,'height',None),'mode':self.mode,'groups':self.opts.groups,'quality':self.quality,'mountain':self.opts.mountain,'startedLocal':self.epoch,'elapsedSeconds':round(time.monotonic()-self.started,2),'complete':self.complete,'cases':self.results,'inProgress':self.current,'findings':self.findings,'limits':self.limits}
        tmp=self.path.with_suffix('.tmp');tmp.write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf8');tmp.replace(self.path)
    def note(self,kind,detail,page=None):
        key=(self.label,kind,detail[:200])
        if key in self.found:return
        self.found.add(key);d={'case':self.label,'kind':kind,'detail':detail[:1200]}
        self.findings.append(d)
        # Limit contact sheets on long runs; each issue still has exact selectors and course.
        if page is not None and len(self.findings)<=12:
            path=self.out/f'finding-{len(self.findings):03}.jpg'
            try:page.screenshot(path=str(path),type='jpeg',quality=65,timeout=2500);d['photo']=path.name
            except Exception:pass
        self.save()
    def new_page(self):
        ctx=self.browser.new_context(viewport={'width':self.opts.width,'height':self.opts.height},service_workers='block',accept_downloads=False)
        self.contexts.append(ctx)
        def route(r):
            if local(r.request.url,self.port):r.continue_()
            else:r.abort();self.note('blocked-external-request',r.request.url)
        ctx.route('**/*',route)
        # Prevent game-provided public STUN/relay URLs even if a friend action is pressed by mistake.
        ctx.add_init_script("""window.requestAnimationFrame=()=>1;
          const RTC=window.RTCPeerConnection;window.RTCPeerConnection=class extends RTC{
            constructor(o,...rest){super({...o,iceServers:(o?.iceServers||[]).filter(s=>[s.urls].flat().every(u=>/^stun:127\\.0\\.0\\.1:\\d+$/.test(u)))},...rest)}};
          const WS=window.WebSocket;window.WebSocket=class extends WS{constructor(u,...r){if(!['localhost','127.0.0.1','[::1]'].includes(new URL(u,location.href).hostname))throw Error('Robot blocked external WebSocket');super(u,...r)}};
          if(!localStorage.getItem('aw2.settings'))localStorage.setItem('aw2.settings','SETTINGS')""".replace('SETTINGS',json.dumps({'quality':self.quality,'auto':False,'boardhelp':True})))
        p=ctx.new_page();p.set_default_timeout(18000)
        p.on('pageerror',lambda e:self.note('pageerror',str(e)))
        p.on('crash',lambda:self.note('browser-crash','Chromium renderer stopped'))
        p.goto(self.url,wait_until='domcontentloaded',timeout=90000)
        self.ready(p)
        return p
    def ready(self,p=None):
        (p or self.page).wait_for_function('window.testGame?.ready && testGame.world?.rider && !!window.robot',polling=80,timeout=90000)
    def action(self,cmd,page=None):
        p=page or self.page;p.evaluate('a=>testGame.action(a)',cmd);self.ready(p)
    def frames(self,n=1,dt=.16,page=None):
        (page or self.page).evaluate('([n,ms])=>{window.zClock=Math.max(window.zClock||0,performance.now());for(let i=0;i<n;i++){window.zClock+=ms;testGame.frame(window.zClock)}}',[n,dt*1000])
    def audit(self,label,page=None):
        p=page or self.page
        got=p.evaluate('robot.inspect()')
        for s in got['findings']:self.note('observation',label+': '+s,p)
        if self.current is not None:self.current.setdefault('samples',[]).append({**got,'label':label})
        return got
    def case(self,name,callback):
        self.label=name;start=time.monotonic();before=len(self.findings);entry={'case':name};self.current=entry;self.save()
        try:
            result=callback()
            entry['status']='observations' if len(self.findings)>before else 'passed'
            if result is not None:entry['result']=result
        except Exception as e:
            entry['status']='failed';entry['error']=str(e)[:1600]
            self.note('failure',entry['error'],self.page)
        finally:
            entry['seconds']=round(time.monotonic()-start,2);self.results.append(entry)
            print(entry['status'],name,entry['seconds'],entry.get('error','')[:130],flush=True)
            self.current=None;self.save()
        return entry['status']!='failed'
    def overlays(self,page=None):
        p=page or self.page;screen=p.evaluate('testGame.screen')
        if screen not in ('ride','lift'):return
        for cmd,want in [('phone:open:home','home'),('phone:app:map','map')]:
            self.action(cmd,p)
            if not p.evaluate('s=>testGame.phone.open&&testGame.phone.app===s',want):raise AssertionError(cmd+' did not open')
            # Controls slide into view over 260 ms; audit final geometry, not the transition.
            p.wait_for_function("(()=>{const e=document.querySelector('#phone.open');return e && getComputedStyle(e).transform==='none'})()",polling=30,timeout=3000)
            self.audit(want,p)
        self.action('phone:close',p)
        if screen=='ride':
            self.action('pause',p)
            if not p.evaluate("testGame.dialogs.at(-1)==='pause'"):raise AssertionError('Pause did not open')
            self.audit('pause',p);self.action('resume',p)
    def shot(self,base,page=None):
        (page or self.page).screenshot(path=str(self.out/(base+'.jpg')),type='jpeg',quality=70,timeout=15000)
    def compare(self):
        # Same boot, settings, rider, camera and viewport, pristine vs observed build.
        p=self.page; pair={}
        for tag,url in [('before',f'http://127.0.0.1:{self.port}/index.html'),('after',self.url)]:
            p.goto(url,wait_until='domcontentloaded',timeout=90000)
            p.wait_for_function('window.testGame?.ready&&testGame.world?.rider',polling=80,timeout=90000)
            self.frames(2,0.03,p)
            pair[tag]=p.evaluate('''()=>{const w=testGame.world,ren=w.renderer;ren.render(w.scene,w.camera);
              return {screen:testGame.screen,draws:ren.info.render.calls,triangles:ren.info.render.triangles,quality:testGame.governor.rung}}''')
            self.shot(tag+'-menu-'+self.quality,p)
        return pair
    def pistes(self):
        p=self.page
        cat,modes=p.evaluate('[robot.catalog,robot.modes]')
        for n,r,mode,board in schedule(cat,modes,self.mode=='quick'):
            if self.opts.mountain is not None and self.opts.mountain!=n:continue
            title=f'{cat[n]["name"]} / {cat[n]["runs"][r]} / {mode} / '+('board' if board else 'skis')
            if title in self.previous:continue
            def ride():
                p.evaluate('a=>robot.pick(...a)',[n,r,mode,board]);self.ready()
                self.frames(2);self.audit('start');self.overlays()
                if not (self.out/'piste-start.jpg').exists():self.shot('piste-start')
                old=0;stranded=0;seen=set();count=0;worst=[]
                while count<60:
                    v=p.evaluate('robot.rideSlice(12)');count+=1
                    for issue in v['issues']:self.note('physics',issue,p)
                    if v['ended']:break
                    if v['d']<old+1:stranded+=12
                    else:stranded=0
                    if stranded>=36:raise AssertionError('pilot stalled for 36 simulation seconds: '+json.dumps(v))
                    old=v['d'];part=int(4*old/v['length'])
                    if part not in seen:
                        seen.add(part);self.frames();self.audit(f'{round(old)} m')
                        if not (self.out/'piste-riding.jpg').exists():self.shot('piste-riding')
                if not v['ended']:raise AssertionError('No finish in 720 simulated seconds: '+json.dumps(v))
                if p.evaluate('testGame.screen')!='finish':raise AssertionError('Expected result screen after finish')
                self.audit('finish');self.action('quit')
                return {'mountain':n,'route':r,'mode':mode,'board':board,'simSeconds':round(v['time'],2),'metres':round(v['d'],1)}
            self.case(title,ride)
def main(argv=None):
    a=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawTextHelpFormatter)
    m=a.add_mutually_exclusive_group();m.add_argument('--quick',action='store_const',const='quick',dest='mode');m.add_argument('--full',action='store_const',const='full',dest='mode')
    a.set_defaults(mode='quick');a.add_argument('--group',action='append',choices=GROUPS,dest='groups');a.add_argument('--mountain',type=int,help='0-based mountain index (pistes only)');a.add_argument('--out',default='robot-report')
    a.add_argument('--resume',action='store_true',help='reuse completed clean piste cases from an interrupted report on the same build');a.add_argument('--compare',action='store_true',help='capture matched stock/observed menu photos and draw counts');a.add_argument('--width',type=int,default=880);a.add_argument('--height',type=int,default=600);a.add_argument('--quality',choices=['eco','medium','high','ultra'],default='eco')
    args=a.parse_args(argv);args.groups=args.groups or list(GROUPS)
    from playwright.sync_api import sync_playwright
    with server() as s,sync_playwright() as pw:
        binary=os.environ.get('AW_CHROMIUM');launch={'executable_path':binary} if binary else {}
        browser=pw.chromium.launch(headless=True,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-dev-shm-usage','--disable-background-networking'],**launch)
        bot=Bot(browser,s.server_port,args);bot.epoch=time.strftime('%Y-%m-%d %H:%M:%S');bot.build_id=hashlib.sha256(s.bundle+s.shell).hexdigest();bot.resume();bot.save()
        try:
            bot.page=bot.new_page();bot.frames(2)
            if args.compare:bot.case('stock-vs-robot draw counts and photos',bot.compare)
            for g in args.groups:
                if g=='pistes':bot.pistes()
                elif g=='friends':
                    from robot_friends import run_friends
                    run_friends(bot)
                else:
                    from robot_adventures import run_story, run_awkward, run_lifts
                    {'lifts':run_lifts,'story':run_story,'awkward':run_awkward}[g](bot)
            bot.complete=True
        finally:bot.save();browser.close()
        print(f'{len(bot.results)} cases, {len(bot.findings)} findings. {bot.path}',flush=True)
        return int(bool(bot.findings) or any(x['status']=='failed' for x in bot.results))
if __name__=='__main__':sys.exit(main())
