#!/usr/bin/env python3
"""Isolated E6 replay regression, not a soak. No gameplay state/clock is staged.
python replay-diagnosis.py ROOT OUT --phase before|after [--chromium PATH]
"before" expects to reproduce the one-click fault; "after" expects it repaired.
"""
import argparse, datetime, functools, hashlib, http.server, json, os, pathlib, re, shutil
import subprocess, threading, time, traceback
from playwright.sync_api import sync_playwright

cli=argparse.ArgumentParser(description=__doc__)
cli.add_argument('root',type=pathlib.Path);cli.add_argument('out',type=pathlib.Path)
cli.add_argument('--phase',choices=('before','after'),required=True)
cli.add_argument('--chromium',default=os.environ.get('CHROMIUM') or shutil.which('chromium'))
a=cli.parse_args();root=a.root.resolve();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
timeline=out/'replay-timeline.jsonl';result=out/'replay-result.json'
if timeline.exists() or result.exists():raise SystemExit('Refusing to overwrite existing evidence; choose a fresh output directory.')
if not a.chromium:raise SystemExit('Set CHROMIUM or --chromium to the local Chromium executable.')
start=time.monotonic();pageErrors=[];blocked=[];verified=[];rawCross=None;srv=None;browser=None;success=False

def utc():return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')
def record(event,**f):
    row=dict(event=event,utc=utc(),wallSeconds=round(time.monotonic()-start,4),**f)
    with timeline.open('a',encoding='utf8') as h:h.write(json.dumps(row,separators=(',',':'))+'\n')
def check(name,yes):
    record('assert',name=name,passed=bool(yes))
    if not yes:raise AssertionError(name)
    verified.append(name)

# Production build mode. No test-only film hold, action hook, cache rewrite or fake input.
# The only appended code reads state. A capture-phase listener counts actual browser clicks.
observer=r"""
window.e6ReplayProbe=()=>{
 const v=books.saga.view(),p=film.plan,w=world,c=course,show=s=>{let e=document.querySelector(s);return !!(e?.getClientRects().length&&!e.closest('[inert],[hidden]')&&getComputedStyle(e).visibility!=='hidden')};
 return {ms:performance.now(),ready:!busy,screen,dialogs:[...dialogs],course:c?{n:c.mountain,r:c.route,id:c.m.id,mode:c.mode}:null,visibleCareer:show('#pop .career'),visibleWatch:show('#pop [data-do=scene]'),visibleSkip:show('.cut-skip'),film:{on:film.on,key:p?.key||null,t:film.on?film.t:null,beat:film.on?film.i:null,held:film.held,asked:film.asked||null,seen:[...film.seen]},graphics:{frame:w?.renderer?.info?.render?.frame||0,draws:w?.renderer?.info?.render?.calls||0,lost:w?.renderer?.getContext().isContextLost()??null},story:{step:v.step,stage:v.stage,item:v.item?.id,done:v.done,points:v.points,form:v.form,tiers:v.tiers,picks:v.picks,saved:localStorage.getItem(books.saga.book.key)},actualWatchClicks:window.e6WatchCount||0};
};
document.addEventListener('click',e=>{if(e.target.closest?.('#pop [data-do=scene]'))window.e6WatchCount=(window.e6WatchCount||0)+1},true);
"""
try:
    source=(root/'src/main.js').read_bytes();sha=hashlib.sha256(source).hexdigest()
    es="""const fs=require('fs'),p=require('path');require('esbuild').build({stdin:{contents:fs.readFileSync(0,'utf8'),sourcefile:'main.js',resolveDir:p.resolve('src')},bundle:true,write:false,minify:true,target:'es2021',define:{__TEST__:'false'}}).then(r=>process.stdout.write(r.outputFiles[0].contents)).catch(e=>{console.error(e);process.exitCode=1})"""
    js=subprocess.check_output(['node','-e',es],cwd=root,input=source+b'\n'+observer.encode())
    rule=re.search(r"\[([^\]]*?'style'[^\]]*)\]\.map\(f=>fs.readFile",(root/'tools/build.mjs').read_text())
    if not rule:raise RuntimeError('Cannot verify game stylesheet load order')
    styles=re.findall(r"'([\w-]+)'",rule.group(1));css='\n'.join((root/'src'/(s+'.css')).read_text() for s in styles)
    shell=(root/'index.html').read_text()
    assert shell.count('/* STYLES */')==1 and shell.count('<script>/* GAME */</script>')==1
    html=shell.replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/game.js"></script>').encode()
    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self,*_):pass
        def do_GET(self):
            v={'/':(html,'text/html;charset=utf-8'),'/game.js':(js,'application/javascript')}.get(self.path.split('?')[0])
            if v is None:return super().do_GET()
            self.send_response(200);self.send_header('Content-Type',v[1]);self.send_header('Content-Length',str(len(v[0])));self.end_headers();self.wfile.write(v[0])
    srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'public')))
    threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}/'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking','--no-default-browser-check'])
        ctx=browser.new_context(viewport={'width':720,'height':480},device_scale_factor=1,service_workers='block',reduced_motion='no-preference')
        def local(req):
            if req.request.url.startswith((url,'data:','blob:')):return req.continue_()
            blocked.append(req.request.url.split('?')[0]);record('external-blocked',url=blocked[-1]);req.abort()
        ctx.route('**/*',local);p=ctx.new_page();p.set_default_timeout(65000)
        p.on('pageerror',lambda e:(pageErrors.append(str(e)),record('page-error',text=str(e))))
        p.on('requestfailed',lambda r:record('request-failed',path=r.url.removeprefix(url).split('?')[0],why=r.failure))
        p.on('response',lambda r:record('http-error',code=r.status,path=r.url.removeprefix(url).split('?')[0]) if r.status>=400 else None)
        def read():return p.evaluate("()=>window.e6ReplayProbe?.()||null")
        def wait(label,fn,timeout=100):
            limit=time.monotonic()+timeout
            while True:
                s=read();record('observe',tag=label,state=s)
                if s and fn(s):return s
                if time.monotonic()>=limit:raise TimeoutError(label)
                p.wait_for_timeout(550)
        def click(sel):
            record('input',selector=sel);p.locator(sel).first.click(timeout=65000)
        def target(s,r):return s['ready'] and s.get('course') and (s['course']['n'],s['course']['r'])==(0,r)
        def story_menu():click('#tab-0');click('#slide-0 [data-main]')
        def moving(label):
            s=wait(label+'-opening',lambda s:target(s,4) and s['film']['on'] and s['film']['key']=='box' and s['visibleSkip'])
            t=s['film']['t'];last=wait(label+'-moving',lambda k:k['film']['on'] and k['film']['t'] is not None and k['film']['t']-t>=.35)
            check(label+': live box scene advanced on its own clock',last['graphics']['draws']>0 and last['graphics']['lost']==False)
        def skip(label):
            click('.cut-skip');wait(label,lambda s:target(s,4) and not s['film']['on'] and s['visibleCareer'])
        def one_click(label):
            before=read()['actualWatchClicks'];click('#pop [data-do="scene"]')
            now=read();record('one-watch-click',tag=label,clicksBefore=before,state=now)
            check(label+': exactly one actual Watch click',now['actualWatchClicks']==before+1)
        def quiet(label,r,seconds):
            # Proof window starts AFTER the expected target and career panel are ready.
            end=time.monotonic()+seconds
            while True:
                s=read();record('settled-observe',tag=label,state=s)
                if s['film']['on'] or s['visibleSkip']:return False
                if not target(s,r) or not s['visibleCareer']:raise AssertionError(label+': target did not stay ready')
                if time.monotonic()>=end:return True
                p.wait_for_timeout(500)
        record('start',phase=a.phase,mainSHA256=sha,browser=browser.version,css=styles,viewport=[720,480])
        p.goto(url,wait_until='domcontentloaded',timeout=100000);click('[data-trailhead=menu]')
        s=wait('home-entry',lambda s:s['ready'] and s['screen']=='menu' and s['graphics']['frame']>0)
        check('normal production cinematic policy is enabled',s['film']['held']==False)
        before=s['story']
        # Real Free Ski map chooses Suncrest; never inject a player/save or use a scene-setter.
        click('#tab-2')
        if p.locator('[data-do=free-open]:visible').count():click('[data-do=free-open]')
        click('#slide-2 [data-do=map]');click('[data-do="pick:0"]');click('[data-do="mode:race"]');click('button.course[data-do="route:0"]');click('[data-do=choose]')
        wait('free-ski-origin',lambda s:target(s,0) and s['screen']=='menu')
        story_menu();moving('first-automatic');skip('first-skip')
        # Same-piste replay control. One tap can directly start from the already loaded scene.
        one_click('same-piste-control');moving('same-piste-control');skip('same-piste-skip')
        click('#pop [data-do=quit]');wait('back-to-original',lambda s:target(s,0) and not s['visibleCareer'])
        story_menu()
        wait('already-seen-briefer',lambda s:s['ready'] and s['visibleCareer'] and s['visibleWatch'])
        check('automatic repeat stays suppressed on original route',quiet('already-seen-text',0,2.0))
        one_click('different-piste')
        # An old build still successfully loads the correct target and restores the career modal;
        # only replay intent is lost. Don't misclassify a network/loading timeout as this bug.
        arrived=wait('different-piste-target',lambda s:target(s,4) and (s['film']['on'] or s['visibleCareer']))
        rawCross=arrived['film']['on'] or not quiet('different-piste-after-load',4,5)
        if rawCross:
            moving('different-piste-one-click');skip('different-piste-skip')
        else:
            check('failure is a settled text panel on correct route, not an unresolved load',read()['visibleWatch'] and read()['film']['key'] is None)
            one_click('different-piste-retry');moving('different-piste-retry');skip('retry-skip')
        click('#pop [data-do=quit]');wait('back-after-replay',lambda s:target(s,0) and not s['visibleCareer'])
        story_menu();wait('final-already-seen-briefer',lambda s:s['ready'] and s['visibleCareer'] and s['visibleWatch'])
        check('explicit replay did not enable automatic replay for future entries',quiet('final-suppressed',0,2))
        after=read();record('progress-compare',before=before,after=after['story'])
        check('no saga step, stage, award, save or curriculum progress changed',before==after['story'])
        check('no page errors or outside requests',not pageErrors and not blocked)
        check('reproduced original failure' if a.phase=='before' else 'repaired cross-piste explicit replay',rawCross==(a.phase=='after'))
        ctx.close();browser.close();success=True
except Exception as e:
    record('exception',error=str(e),trace=traceback.format_exc())
finally:
    if srv:srv.shutdown();srv.server_close()
    data=dict(phase=a.phase,passed=success,oneClickAcrossPistes=rawCross,verified=verified,elapsedWallSeconds=round(time.monotonic()-start,3),pageErrors=pageErrors,externalRequests=blocked)
    result.write_text(json.dumps(data,indent=2)+'\n');print(json.dumps(data,indent=2))
raise SystemExit(0 if success else 1)
