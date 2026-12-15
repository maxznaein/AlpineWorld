"""Offline GPU fixture. Draw only the game engine without the hosted studio."""
import subprocess,base64,pathlib,sys,json
from playwright.sync_api import sync_playwright
target=pathlib.Path('../scratch/shots').resolve()
target.mkdir(exist_ok=True,parents=True)
bundle = subprocess.check_output(['node_modules/.bin/esbuild','tests/scene.js','--bundle','--minify']).decode()
assets={f.name:'data:image/webp;base64,'+base64.b64encode(f.read_bytes()).decode() for f in pathlib.Path('public/assets').glob('*.webp')}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1280,'height':800})
 page.on('console',lambda m:print(m.text[:2600]) if m.type!='warning' else None)
 page.on('pageerror',lambda e:print(str(e)[:800]))
 page.set_content('<body style="margin:0"><canvas style="width:100%;height:100%"></canvas><script>window.ALPINE_ASSETS='+json.dumps(assets)+';'+bundle+'</script></body>')
 for spec in sys.argv[1:] or ['menu:0','ski:0,0,"ride",false,127,3.25,-.85','board:0,0,"ride",true,372,5.7,.71','dress:0,0,"edit"']:
    name,args=spec.split(':')
    if '@' in name:
      name,size=name.split('@');w,h=map(int,size.split('x'));page.set_viewport_size({'width':w,'height':h})
    page.evaluate('draw('+args+')')
    page.screenshot(path=target/(name+'.png'))
 b.close()
