from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,time,sys,os,tempfile
# Run after node tools/build.mjs --test. AW_CHROMIUM may name an existing Chromium.
# Optional arguments: phone / ipad / wide; screenshots go to V1_EVIDENCE or a temp folder.
project=Path(__file__).resolve().parents[1]
here=Path(os.environ.get('V1_EVIDENCE') or tempfile.mkdtemp(prefix='piste-picker-'))
(here/'after').mkdir(parents=True,exist_ok=True)
print('Evidence:',here)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('AW_CHROMIUM'),args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'])
 for mode in ['after']:
  for name,w,h,tier,touch in [('phone',390,844,'eco',True),('ipad',820,1180,'medium',True),('wide',1440,900,'ultra',False)]:
   if len(sys.argv)>1 and name not in sys.argv[1:]:continue
   root=project/'test-build'
   ctx=b.new_context(viewport=dict(width=w,height=h),has_touch=touch,is_mobile=touch,device_scale_factor=1,service_workers='block',reduced_motion='reduce')
   p=ctx.new_page();err=[];p.on('pageerror',lambda e:err.append(str(e)))
   p.add_init_script(f"window.requestAnimationFrame=()=>1;localStorage.setItem('aw2.settings',JSON.stringify({{quality:'{tier}',auto:false,sound:false,v29:true}}));localStorage.setItem('alpineworld.roam.v1','1')")
   p.route('https://game.test/**',lambda r:r.fulfill(path=str(root/'AlpineWorld.html')) if r.request.url=='https://game.test/' else r.fulfill(status=404,body=''))
   p.goto('https://game.test/',timeout=120000)
   p.wait_for_function("window.testGame?.ready&&testGame.world.c",timeout=120000,polling=90)
   cdp=ctx.new_cdp_session(p);results=[]
   def frame():p.evaluate("()=>{testGame.redraw();testGame.frame(performance.now()+20)}")
   def shot(tag):
    f=here/mode/(name+'-'+tag+'.jpg')
    f.write_bytes(base64.b64decode(cdp.send('Page.captureScreenshot',{'format':'jpeg','quality':74})['data']))
   def act(a):return p.evaluate('a=>testGame.action(a)',a)
   def ck(label,test):
    assert test,(name,mode,label);results.append(label)
   def btn(a):
    item=p.locator('[data-do="'+a+'"]:visible').first
    item.click(force=True,timeout=10000)
   act('slide:2');act('free-open');p.wait_for_selector('.s-free .pick',state='attached');btn('map');frame()
   print(mode,name,tier,'stats',p.evaluate('()=>{const i=testGame.world.renderer.info.render;return [i.calls,i.triangles,testGame.world.quality]}'),flush=True)
   ck('map opens',p.locator('#relief').count()==1)
   listed=p.locator('.course-list .course').count()
   btn('piste-find:map');d=p.locator('dialog[open]');ck('directory opens',d.count()==1);ck('heading and search do not overlap',d.evaluate("e=>e.querySelector('.dir-header').getBoundingClientRect().bottom<=e.querySelector('.dir-search').getBoundingClientRect().top"))
   ck('current mountain matches main list',d.locator('[data-choice]').count()==listed)
   d.locator('[data-order]').click(force=True)
   lengths=d.locator('.dir-rows strong').all_text_contents()
   ck('numeric shortest first',[float(x.split()[0]) for x in lengths]==sorted(float(x.split()[0]) for x in lengths))
   d.locator('[data-grade]').click(force=True);ck('grade filter',0<d.locator('[data-choice]').count()<listed)
   shot('colours')
   p.keyboard.press('Escape');ck('escape restores opener',p.evaluate("document.activeElement.dataset.do==='piste-find:map'"))
   btn('piste-find:map');d.locator('[data-area]').select_option('');ck('all mountains present',len(set(x.split(',')[0] for x in d.locator('[data-choice]').evaluate_all("els=>els.map(e=>e.dataset.choice)")))==d.locator('[data-area] option').count()-1)
   d.locator('input').fill('lumiere aiguille');ck('accent-folded search',d.locator('[data-choice]').count()==1)
   d.locator('input').press('ArrowDown');p.keyboard.press('Enter')
   ck('right route and mountain',p.locator('.course[aria-pressed=true]').get_attribute('data-do')=='route:2' and p.locator('.base.chosen').get_attribute('data-do')=='pick:4')
   # Real controller polling path: inject a standard Gamepad snapshot; emulate one press + release.
   p.evaluate("""()=>{window.qaButtons=Array.from({length:16},()=>({pressed:false}));Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{connected:true,axes:[0,0],buttons:qaButtons}]});document.querySelector('[data-do="piste-find:map"]').focus();}""")
   def pad(i):
    p.evaluate("""i=>{let t=performance.now();qaButtons[i].pressed=true;testGame.frame(t+40);qaButtons[i].pressed=false;testGame.frame(t+65)}""",i)
   pad(0);ck('controller A opens',d.count()==1);pad(13);ck('D-pad focuses search',p.evaluate("document.activeElement.type==='search'"));pad(13);ck('D-pad reaches mountain chooser',p.evaluate("document.activeElement.hasAttribute('data-area')"));pad(15);ck('D-pad changes mountain',d.locator('[data-area]').input_value()=='5');pad(1);ck('controller B closes',d.count()==0)
   btn('choose');p.wait_for_function("testGame.screen==='menu'&&testGame.ready",polling=80)
   act('slide:2');btn('boards');p.locator('.boards [data-do^="piste-find"]').click(force=True)
   d.locator('[data-area]').select_option('');d.locator('input').fill('vento suncrest');d.locator('[data-choice]').click(force=True)
   ck('board switched atomically',p.locator('.boards h3').first.inner_text().startswith('Suncrest'))
   shot('leaderboard')
   if name=='phone':
    btn('close');act('roam-again');p.wait_for_selector('.roam-board')
    p.locator('[data-do="piste-find:travel"]').click(force=True)
    d.locator('[data-area]').select_option('2');d.locator('input').fill('Chinook');ck('travel search returns correct piste',d.locator('[data-choice]').get_attribute('data-choice')=='2,6')
    shot('travel');d.locator('[data-choice]').click(force=True)
    p.wait_for_function("testGame.ready&&testGame.screen==='ride'&&testGame.course.name==='Chinook'",polling=100,timeout=60000)
    ck('travel selection starts Free Roam on correct mountain',p.evaluate("testGame.course.mode==='free'&&testGame.player.n===2"))
   ck('zero uncaught errors',not err)
   print(name,len(results),'checks',results,flush=True);ctx.close()
 b.close()
