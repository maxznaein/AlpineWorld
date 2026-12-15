import subprocess,base64,pathlib
from playwright.sync_api import sync_playwright
target=pathlib.Path('../scratch/shots').resolve()
target.mkdir(exist_ok=True,parents=True)
bundle = subprocess.check_output(['node_modules/.bin/esbuild','tests/stance.js','--bundle','--minify']).decode()
env=base64.b64encode(open('public/assets/vento.webp','rb').read()).decode()
(target/'rig.html').write_text('<body style="margin:0"><canvas></canvas><script>window.asset="data:image/webp;base64,'+env+'";'+bundle+'</script></body>')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1730,'height':866})
 page.on('console',lambda m:print(m.text[:550]))
 page.on('pageerror',lambda e:print(str(e)[:400]))
 page.set_content((target/'rig.html').read_text())
 page.wait_for_function('window.ok',timeout=22000)
 for i,args in enumerate([None,'1','0,1.39','1,1.39','0,3.31','1,3.31']):
    if args:page.evaluate('stances('+args+')')
    page.screenshot(path=target/f'stance{i}.png')
 b.close()
