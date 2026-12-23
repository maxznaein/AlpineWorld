"""Exercise real IndexedDB transactions in a fresh isolated browser, with tiny test blobs.
Usage from the project root: CHROMIUM=/path/to/chromium python tools/album-capacity-check.py
No game data, account, or external endpoint is used. Requires Python Playwright for QA only.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os, threading
from playwright.sync_api import sync_playwright
module = (Path(__file__).resolve().parent.parent / 'src/run-album-store.js').read_bytes()
class Local(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_GET(self):
        js = self.path == '/run-album-store.js'
        if not js and self.path != '/':
            self.send_error(404); return
        self.send_response(200); self.send_header('Content-Type','text/javascript' if js else 'text/html'); self.end_headers()
        self.wfile.write(module if js else b'<!doctype html><title>Local album capacity test</title>')
server = ThreadingHTTPServer(('127.0.0.1',0), Local)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = 'http://127.0.0.1:'+str(server.server_port)+'/'
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None, args=['--no-sandbox','--disable-background-networking'])
        try:
            ctx = b.new_context(service_workers='block')
            ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
            page=ctx.new_page(); page.goto(url)
            result=page.evaluate("""async () => {
              const {runAlbum,albumLimit}=await import('/run-album-store.js');const disk=runAlbum(indexedDB);
              const tiny=new Blob(['small'],{type:'image/jpeg'});
              const shot=k=>({photo:tiny,thumb:tiny,mountain:'Tarnholt',course:'Test '+k,at:k});
              const keys=[];for(let i=0;i<albumLimit-1;i++)keys.push(await disk.save(shot(i)));
              const race=await Promise.allSettled([disk.save(shot(23)),runAlbum(indexedDB).save(shot(24))]);
              const accepted=race.filter(e=>e.status==='fulfilled'),rejected=race.filter(e=>e.status==='rejected');
              const rows=await disk.list();
              if(accepted.length!==1||rejected.length!==1||!rejected[0].reason.message.includes('full')||rows.length!==24||keys.some(k=>!rows.some(r=>r.id===k)))throw Error('Atomic capacity check failed');
              const oldest=keys[0],last=accepted[0].value;await disk.postcard(last,{caption:'A note',style:'field'});
              await disk.remove(oldest);const replacement=await disk.save(shot(25)),final=await disk.list();
              if(replacement<=last||final.length!==24||final.some(r=>r.id===oldest)||final.find(r=>r.id===last)?.card?.caption!=='A note')throw Error('Selective delete and replace failed');
              return ['23 existing photos retained through racing saves for the final slot','One new photo accepted and the other refused; album stayed at 24','Confirmed deletion freed one place; unrelated postcard metadata survived'];
            }""")
            for check in result:print('PASS:',check)
        finally:b.close()
finally:server.shutdown(); server.server_close()
