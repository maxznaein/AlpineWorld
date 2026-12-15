"""Exercise the real menu, event bridge, chapter selection, saving and cancellation."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('AW_CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader'])
    page=b.new_page(viewport={'width':1024,'height':768},has_touch=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("window.requestAnimationFrame=()=>1")
    page.route('https://alpine.test/**',lambda route:route.fulfill(path='test-build/AlpineWorld.html',content_type='text/html'))
    page.goto('https://alpine.test/')
    def wait():
        page.wait_for_function('()=>window.testGame?.ready',polling=100,timeout=40000)
    def click(action):
        page.evaluate('action=>testGame.action(action)',action)
        wait()
    wait()
    click('story')
    click('chapter:0')
    click('pause')
    click('quit')
    assert page.evaluate('testGame.tour.view().index')==0
    for i in range(7):
        click('story')
        click('chapter:1' if i==5 else 'chapter:0')
        assert page.evaluate('testGame.screen')=='ride'
        # Use the actual 120Hz simulation without rendering intermediate frames.
        result=page.evaluate("testGame.simulateStory()")
        print(i,result,flush=True)
        assert result['ended'] and result['index']==[1,2,3,4,4,5,6][i]
        if i==2:
            page.reload()
            wait()
            assert page.evaluate('testGame.tour.view().index')==3
    click('story')
    assert 'All six peaks mapped' in page.inner_text('body')
    assert not errors,errors
    b.close()
