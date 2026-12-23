"""D4 private Album + Postcard acceptance. Uses the actual game and local Chromium.
Usage: CHROMIUM=/path/to/chromium python tools/robot-album.py ROOT before|after desktop|phone OUT
Requires Python Playwright and Pillow for QA (not game dependencies).
Each run uses an isolated profile; no outside network requests or real user saves.
"""
import argparse,base64,hashlib,http.server,functools,io,json,os,pathlib,subprocess,threading
from PIL import Image,ImageStat,ImageChops
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('root',type=pathlib.Path);ap.add_argument('stage',choices=['before','after']);ap.add_argument('device',choices=['desktop','phone']);ap.add_argument('out',type=pathlib.Path);args=ap.parse_args()
root=args.root.resolve();out=args.out.resolve();out.mkdir(parents=True,exist_ok=True);phone=args.device=='phone';tag=args.stage+'-'+args.device;after=args.stage=='after';w,h=(390,844) if phone else (1366,768);quality='high' if phone else 'ultra'
js=subprocess.check_output(['node','tools/robot-build.mjs'],cwd=root)
css='\n'.join((root/'src'/(s+'.css')).read_text() for s in ['style','phone','resort'])
html=(root/'index.html').read_text().replace('/* STYLES */',css).replace('<script>/* GAME */</script>','<script src="/local-test.js"></script>').encode()
class Local(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path in ['/','/local-test.js']:
   page=self.path=='/';body=html if page else js;self.send_response(200);self.send_header('Content-Type','text/html' if page else 'application/javascript');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
  else:super().do_GET()
host=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Local,directory=str(root/'public')));threading.Thread(target=host.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(host.server_port)+'/';report=dict(stage=args.stage,device=args.device,viewport=[w,h],quality=quality,checks=[],errors=[])
def ok(condition,name):
 if not condition:raise AssertionError(name)
 report['checks'].append(name);print(name,flush=True)
def picture(page,name):page.screenshot(path=str(out/f'{tag}-{name}.jpg'),type='jpeg',quality=85,timeout=60000)
def bitmap(data):return Image.open(io.BytesIO(data)).convert('RGB')
def picture_info(data):
 img=bitmap(data);return dict(dimensions=list(img.size),bytes=len(data),sha256=hashlib.sha256(data).hexdigest(),rgb_range=img.getextrema())
def run(p):
 def ready():p.wait_for_function("window.testGame?.ready && testGame.world?.rider && testGame.screen",timeout=120000,polling=120)
 def button(action):return p.locator('[data-do="'+action+'"]:visible').first
 def click(action):
  b=button(action);(b.tap if phone else b.click)(force=True)
 def gofree():
  p.locator('#tab-2').click(force=True)
  if button('free-open').count():click('free-open')
 def frames(n=2):p.evaluate("n=>{let t=performance.now();for(let i=1;i<=n;i++)testGame.frame(t+100*i)}",n)
 p.goto(url,wait_until='domcontentloaded');ready();gofree()
 ok(bool(button('album').count())==after,'Free ski album entry '+('present' if after else 'absent'))
 click('start');p.wait_for_function("testGame.ready&&testGame.screen==='ride'",timeout=120000);frames()
 report['worldQuality']=p.evaluate('testGame.world.quality');report['rung']=p.evaluate('testGame.world.rung');report['course']=p.evaluate('testGame.course.name');report['mountain']=p.evaluate('testGame.course.m.name')
 if button('pause').count():click('pause')
 else:p.keyboard.press('p')
 ok(bool(button('album').count())==after,'Pause album entry '+('present' if after else 'absent'));picture(p,'pause')
 click('snapshot');studio=p.locator('dialog.ps-studio')
 ok(studio.is_visible(),'Genuine photo studio opened')
 with p.expect_download(timeout=40000) as event:studio.locator('a[download]').click(force=True)
 photo=pathlib.Path(event.value.path()).read_bytes();report['original']=picture_info(photo);ok(photo.startswith(b'\x89PNG\r\n\x1a\n') and len(photo)>16000,'Studio exported a real run photograph')
 studio.locator('[data-ps=close]').click(force=True)
 if not after:return
 probe_candidate(p,button,click,gofree,ready,frames,photo)
def probe_candidate(p,button,click,gofree,ready,frames,photo):
 dlg=p.locator('dialog.aw-album');find=lambda a:dlg.locator('[data-album="'+a+'"]:visible').first
 def open_album():
  click('album');dlg.wait_for(state='visible');find('select').wait_for(state='visible');ok(dlg.locator('[data-album=select]').count()==1,'Photo stored in gallery')
 def sel():
  find('select').click();find('postcard').wait_for(state='visible')
 def img_bytes(locator):
  data=locator.evaluate("""async function(el){if(el.decode)await el.decode();let c=document.createElement('canvas');c.width=el.naturalWidth||el.width;c.height=el.naturalHeight||el.height;c.getContext('2d').drawImage(el,0,0);return c.toDataURL('image/png').split(',')[1]}""");return base64.b64decode(data)
 def canvas_bytes():
  return base64.b64decode(dlg.locator('canvas.aw-print').evaluate("el=>el.toDataURL('image/png').split(',')[1]"))
 open_album();ok(report['course'].casefold() in dlg.inner_text().casefold() and report['mountain'].casefold() in dlg.inner_text().casefold(),'Piste and mountain present in actual gallery')
 picture(p,'album')
 find('cards').click();dlg.get_by_text('Your postcard rack is empty',exact=True).wait_for()
 find('all').click();sel();ok(True,'Postcards filter excludes an unedited photo')
 image=dlg.locator('img:visible').first;image.wait_for(state='visible')
 stored=bitmap(img_bytes(image));original=bitmap(photo).resize(stored.size,Image.Resampling.LANCZOS)
 diff=ImageStat.Stat(ImageChops.difference(stored,original)).mean;report['stored_photo_mean_abs_RGB_error']=diff
 ok(max(diff)<12,'Stored JPEG depicts the actual exported run photo');find('postcard').click()
 canvas=dlg.locator('canvas.aw-print');canvas.wait_for(state='visible');inp=dlg.locator('[name=caption]');style=dlg.locator('[name=style]')
 styles=style.locator('option').evaluate_all('opts=>opts.map(x=>x.value)');ok(len(styles)>=2,'Multiple postcard layouts selectable')
 inp.fill('Suncrest, just after first light.');style.select_option(styles[0])
 p.wait_for_timeout(240);one=hashlib.sha256(canvas_bytes()).hexdigest()
 style.select_option(styles[1]);p.wait_for_timeout(240);two=hashlib.sha256(canvas_bytes()).hexdigest()
 ok(one!=two,'Switching postcard style changes rendered pixels')
 inp.fill('Fresh tracks from Vento.');p.wait_for_timeout(240)
 preview=canvas_bytes();ok(hashlib.sha256(preview).hexdigest()!=two,'Edited caption changes postcard pixels')
 ok(dlg.evaluate("el=>{const b=el.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+1&&el.querySelector('.aw-body').scrollWidth<=el.querySelector('.aw-body').clientWidth+1}"),'Editor fits viewport without horizontal scrolling')
 picture(p,'postcard');report['style_options']=styles
 with p.expect_download(timeout=15000) as ev:find('export').click()
 downloaded=ev.value;data=pathlib.Path(downloaded.path()).read_bytes();report['postcard']=picture_info(data);report['postcard_file']=downloaded.suggested_filename
 ok(data.startswith(b'\x89PNG\r\n\x1a\n') and data!=photo,'A separate decorated PNG postcard exported')
 card=bitmap(data);ok(card.size==bitmap(preview).size and ImageChops.difference(card,bitmap(preview)).getbbox() is None,'Downloaded postcard matches composed canvas pixel for pixel')
 # Check that the printed photograph actually depicts the run, not a blank template.
 cw,ch=card.size; iw,ih=stored.size; margin=42 if iw<ih else 54;top=margin+36
 fw=cw-2*margin;fh=ch-top-(266 if iw<ih else 238)
 scale=min(fw/iw,fh/ih);a=round(margin+(fw-iw*scale)/2);b=round(top+(fh-ih*scale)/2)
 crop=card.crop((a,b,a+round(iw*scale),b+round(ih*scale))).resize((80,80),Image.Resampling.LANCZOS)
 scenic=ImageStat.Stat(ImageChops.difference(crop,stored.resize((80,80),Image.Resampling.LANCZOS))).mean
 report['printed_photo_mean_abs_RGB_error']=scenic;ok(max(scenic)<5,'Printed photograph reproduces the actual run image')
 # Capture the actual export for evidence, not a screenshot of the player controls.
 card.thumbnail((900,700));card.save(out/f'{tag}-exported-postcard.jpg',quality=85)
 dlg.get_by_text('PNG download started. Postcard design kept in your album.',exact=True).wait_for()
 find('close').click();p.reload(wait_until='domcontentloaded');ready();gofree()
 open_album();find('cards').click();find('select').wait_for();ok(True,'Postcards filter includes exported design after reload');sel();find('postcard').click();ok(inp.input_value()=='Fresh tracks from Vento.' and style.input_value()==styles[1],'Exported caption and selected style survived reload')
 find('close').click();click('start');p.wait_for_function("testGame.ready&&testGame.screen==='ride'",timeout=120000);frames()
 ok(p.evaluate('testGame.simulateJob().ended'),'Actual test-observed ride reached results');frames(1);open_album();sel();find('delete').click()
 find('confirm-delete').wait_for(state='visible');ok(True,'Delete requires separate confirmation')
 find('cancel').click();ok(find('postcard').is_visible(),'Cancelling delete preserves the photo');find('delete').click()
 find('confirm-delete').click();dlg.get_by_text('Photo removed from this device.',exact=True).wait_for();ok(not dlg.locator('[data-album="select"]').count(),'Confirmed deletion removed selected photo')
 find('close').click();p.reload(wait_until='domcontentloaded');ready();gofree();click('album');dlg.wait_for(state='visible')
 dlg.get_by_text('Your first mountain memory',exact=True).wait_for();ok(not dlg.locator('[data-album="select"]').count(),'Deletion survives reload');find('close').click()

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None,headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-networking'])
 try:
  c=b.new_context(viewport={'width':w,'height':h},has_touch=phone,accept_downloads=True,service_workers='block')
  c.route('**/*',lambda route:route.continue_() if route.request.url.startswith(url) or route.request.url.startswith(('data:','blob:')) else route.abort())
  c.add_init_script("localStorage.setItem('aw2.settings',JSON.stringify({quality:"+json.dumps(quality)+",auto:false,boardhelp:true,sound:false}));window.requestAnimationFrame=()=>1")
  p=c.new_page();p.set_default_timeout(30000);p.on('pageerror',lambda err:report['errors'].append(str(err)));run(p);ok(not report['errors'],'No page errors');report['passed']=True
 except BaseException as e:
  report['passed']=False;report['failure']=str(e);picture(p,'failure');print(p.locator('body').inner_text()[-2400:]);raise
 finally:
  b.close();host.shutdown();host.server_close();(out/(tag+'.json')).write_text(json.dumps(report,indent=2)+'\n')
