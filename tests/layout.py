"""Draw the standalone offline build. No network or server is used."""
import pathlib,sys,json,os,io
from PIL import Image
from playwright.sync_api import sync_playwright
target=pathlib.Path(os.environ.get("AW_SHOTS","../scratch/shots")).resolve()
target.mkdir(exist_ok=True,parents=True)
html=pathlib.Path('test-build/AlpineWorld.html').read_text()
# Control the client animation clock. The screenshots are independent of
# how fast the machine running the software renderer happens to be.
helper="""<script>
const schedule = window.requestAnimationFrame
let callback=null
window.requestAnimationFrame = fn=>{callback=fn;return 1}
window.drawFrame=async function (dt=1){
 await document.fonts.ready
 await new Promise(r=>schedule.call(window,r))
 window.__t=Math.max(window.__t||0,performance.now())+dt
 callback(window.__t)
}
</script>"""
# Only the page's own body tag: the side-by-side seats (pair.js) also have '<body>' in a string.
html=html.replace('<body>','<body>'+helper,1)
def env(p,engine):
 if engine=='webkit':
  path=os.environ.get('AW_WEBKIT')
  if not path and os.path.exists('/workspace/scratch/webkit-run.sh'):path='/workspace/scratch/webkit-run.sh'
  return p.webkit.launch(executable_path=path)
 return p.chromium.launch(executable_path=os.environ.get("AW_CHROMIUM","/usr/bin/chromium"),args=['--enable-unsafe-swiftshader'])
def setup(b,viewport=(1280,800)):
 page=b.new_page(viewport={'width':viewport[0],'height':viewport[1]})
 page.on('console',lambda m:print(m.type,m.text[:1500]) if m.type not in ['warning','debug'] else None)
 page.on('pageerror',lambda e:print('page error',str(e)[:700]))
 page.set_content(html)
 page.wait_for_function("()=>window.testGame?.ready&&callback",timeout=30000,polling=90)
 return page
def shot(page,name):
 page.evaluate('''async()=>{testGame.redraw();await drawFrame(16); await new Promise(r=>setTimeout(r,330))}''')
 for attempt in range(5):
  data=page.screenshot(path=target/(name+'.png'))
  if Image.open(io.BytesIO(data)).getbbox():break
  page.evaluate('''async()=>{await new Promise(r=>schedule.call(window,r));await new Promise(r=>setTimeout(r,340))}''')
 print(name,page.evaluate('''()=>[testGame.screen,document.querySelector('#loading').className,Array.from(document.querySelectorAll('.scroll')).map(n=>[n.offsetHeight,n.scrollHeight])]'''))
def click(page,action):
 page.evaluate("action=>testGame.action(action)",action)
 page.wait_for_function("()=>testGame.ready",polling=50)
if __name__=='__main__':
 with sync_playwright() as p:
  b=env(p,'webkit' if 'webkit' in sys.argv else 'chromium')
  page=setup(b)
  for s in sys.argv[1:] or ['home','map/map','back','edit/edit','back','start/start']:
    if s in ('webkit','chromium'):continue
    parts=s.split('/')
    for a in parts[1:]:
       if a=='_':continue
       if a.startswith('='):
         w,h=map(int,a[1:].split('x'))
         page.set_viewport_size({'width':w,'height':h})
         page.evaluate("()=>window.dispatchEvent(new Event('resize'))")
       else:click(page,a)
    if parts[0]!='_':shot(page,parts[0])
  b.close()
