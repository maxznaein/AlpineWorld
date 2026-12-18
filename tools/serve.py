"""Local offline game launcher for an unzipped project or a Python-readable ZIP."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from zipfile import ZipFile,is_zipfile
import sys
def read_game():
    path=Path(sys.argv[0])
    if path.is_file() and is_zipfile(path):
        with ZipFile(path) as f:
            return f.read('AlpineWorld.html')
    base=Path(__file__).resolve().parent
    if base.name=='tools':base=base.parent
    p=base/'build/AlpineWorld.html'
    return (p if p.exists() else base/'AlpineWorld.html').read_bytes()
class LocalGame(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0] not in ('/','/AlpineWorld.html','/index.html'):
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(game)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(game)
    def log_message(self,*parts):pass
if __name__=='__main__':
    game=read_game()
    port=int(sys.argv[1]) if len(sys.argv)>1 else 8765
    with ThreadingHTTPServer(('127.0.0.1',port),LocalGame) as server:
        print('Open http://127.0.0.1:%d in a browser on this same device.'%server.server_port,flush=True)
        print('Leave this window open while playing. Press Ctrl+C to stop.',flush=True)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
