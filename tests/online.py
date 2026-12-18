"""Run after node tools/build.mjs --test --workspace. Uses two loopback-only seats."""
from playwright.sync_api import sync_playwright
import subprocess,time,os
server=subprocess.Popen(['node','workspace/local.js','--test'],stdout=subprocess.PIPE,text=True)
try:
    for i in range(2):assert server.stdout.readline().startswith('http://127.')
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('AW_CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding'])
        pages=[]
        errors=[]
        for i in range(2):
            page=b.new_page(viewport={'width':768,'height':1024},has_touch=True)
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('console',lambda e:print(e.text[:220],flush=True) if e.type=='error' else None)
            page.add_init_script("""window.requestAnimationFrame=()=>1
            localStorage.setItem('aw2.player',JSON.stringify({n:0,r:0,mode:'bumps',board:location.port==='4312'}))
            localStorage.setItem('aw2.settings',JSON.stringify({quality:'eco'}))""")
            page.goto('http://127.0.0.1:'+str(4311+i))
            pages.append(page)
        a,b2=pages
        def wait(page,cond,timeout=45000):
            try:page.wait_for_function('()=>window.testGame?.ready&&('+cond+')',polling=80,timeout=timeout)
            except Exception:
                print('ERROR',errors,page.evaluate('document.body.innerText'),flush=True)
                raise
        def do(page,cmd):
            page.evaluate('cmd=>document.querySelector(\'[data-do="\'+cmd+\'"]\').click()',cmd)
        for p in pages:
            wait(p,'true')
            do(p,'studio')
            wait(p,"!document.querySelector('.publish').disabled")
        a.evaluate('''()=>{const input=document.querySelector('[name=powder]');input.value=36;input.oninput();document.querySelector('[data-field=powder]').click()}''')
        wait(a,"document.querySelector('#team-state').textContent.includes('Saved')")
        b2.evaluate("document.querySelector('[data-field=powder]').click()")
        wait(b2,"document.querySelector('#team-state').textContent.includes('Another editor')")
        b2.evaluate("document.querySelector('#reload-team').click()")
        wait(b2,"document.querySelector('[name=powder]').value==='36'")
        a.evaluate("document.querySelector('#task-label').value='Check chair clearance';document.querySelector('#task-form').requestSubmit()")
        wait(a,"document.querySelector('#tasks button')")
        b2.evaluate("document.querySelector('#reload-team').click()")
        wait(b2,"document.querySelector('#tasks button')")
        b2.evaluate("document.querySelector('#tasks button').click()")
        wait(b2,"document.querySelector('#tasks button').getAttribute('aria-pressed')==='true'")
        print('Team Studio: shared settings, stale update and task passed',flush=True)
        for p in pages:
            p.evaluate("document.querySelector('#apply-tune').click()")
            wait(p,'testGame.course.tuning.powder===36')
            do(p,'rooms')
        do(a,'host')
        wait(a,'testGame.session?.room')
        code=a.evaluate('testGame.session.room.code')
        b2.locator('#code').fill(code)
        do(b2,'join')
        wait(b2,'testGame.session?.room')
        do(b2,'ready')
        wait(a,'testGame.session.room.players.length===2&&testGame.session.room.players.every(p=>p.ready)')
        do(a,'launch')
        for p in pages: wait(p,"testGame.screen==='ride'")
        assert a.evaluate('testGame.session.room.starts')==b2.evaluate('testGame.session.room.starts')
        print('Countdown shared',flush=True)
        for p in pages:
            wait(p,'testGame.session.remaining()<0')
            p.evaluate('testGame.action("resume")')
            p.evaluate('testGame.frame(performance.now()+160)')
        wait(a,'testGame.session.samples.size===1')
        for p in pages:
            p.evaluate('testGame.frame(performance.now()+350)')
            assert p.evaluate('testGame.world.others.size')==1
        print('Both render remote riders',flush=True)
        b2.reload()
        wait(b2,'true')
        do(b2,'rooms')
        b2.locator('#code').fill(code)
        do(b2,'join')
        wait(b2,"testGame.screen==='ride'")
        print('Rejoined mid-run',flush=True)
        # Final stretch fixture. End-to-end physics from spawn is covered in rooms.test.js.
        wait(a,'-testGame.session.remaining()>testGame.course.length/43+1',60000)
        for p in pages:
            p.evaluate("""()=>{
              testGame.action('resume')
              const c=testGame.course,r=testGame.r
              r.d=c.length-.01;r.x=c.center(r.d);r.speed=10;r.y=r.ground=c.heightAt(r.x,r.d)
              testGame.frame(performance.now()+900)
            }""")
        for p in pages:wait(p,'testGame.session.room.players.every(p=>p.result)')
        do(a,'rematch')
        for p in pages:
            wait(p,'testGame.session.room.round===2')
            assert p.evaluate('testGame.world.others.size===0')
        print('Standings and rematch passed',flush=True)
        for p in pages:
            do(p,'quit')
            wait(p,"testGame.screen==='menu'&&!testGame.session")
        assert not errors,errors
        b.close()
finally:
    server.terminate()
    server.wait()
