#!/usr/bin/env python3
"""Assemble local audit JSONL + JPEG captures into one offline review sheet.
Usage: python tools/robot_screen_sheet.py /path/to/audit /path/to/SCREENS.html
No dependencies or network requests.
"""
from pathlib import Path
from collections import defaultdict
from base64 import b64encode
from html import escape
import io,json,sys
from hashlib import sha256
def report(source,dest):
 rows=defaultdict(dict)
 for line in (source/'audit.jsonl').read_text().splitlines():
  q=json.loads(line);rows[q['title']][q['width'],q['height'],q['version']]=q
 # Compress screenshots for one practical shared document. Pillow is optional;
 # fall back to original JPEG when running this standalone elsewhere.
 try:from PIL import Image
 except ImportError:Image=None
 assets={}
 def store_image(shot):
  raw=shot.read_bytes();key=sha256(raw).hexdigest()[:20];mime='image/jpeg'
  if key not in assets:
   if Image:
    buf=io.BytesIO()
    with Image.open(io.BytesIO(raw)) as im:im.save(buf,format='WEBP',quality=66,method=2)
    if len(buf.getvalue())<len(raw):raw=buf.getvalue();mime='image/webp'
   assets[key]='data:'+mime+';base64,'+b64encode(raw).decode('ascii')
  return key
 out=['<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AlpineWorld · Device screen audit</title><style>html{font:16px/1.45 system-ui;color:#dceadf;background:#102826}body{max-width:1680px;margin:0 auto;padding:2vw}h1,h2,h3{color:#f5f5dd}a{color:#caef8d}header{border-bottom:1px solid #658b79}nav{display:flex;flex-wrap:wrap;gap:5px 12px}section{margin:1.5em 0;break-inside:avoid}article{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.5em}figure{margin:0;background:#203b39;border:1px solid #53736a;border-radius:.6em;padding:.5em}img{display:block;width:100%;height:13rem;object-fit:contain;background:#112020;border-radius:.3em}small{display:block;color:#bed7c9;padding:.3em}figcaption{font-size:.8em}#viewer{text-align:center;max-width:95vw;max-height:95vh;background:#102826;color:white}#viewer img{width:auto;height:auto;max-width:90vw;max-height:80vh}button{font:inherit;border-radius:.3em;min-height:44px;color:inherit;background:#244b43;border:0;cursor:pointer}figure button{display:block;width:100%;padding:0}#viewer::backdrop{background:#071917df}@media(max-width:900px){article{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:500px){article{grid-template-columns:1fr}}@media print{nav,dialog{display:none}article{grid-template-columns:repeat(5,minmax(0,1fr))}img{height:6rem}}</style><header><p>ALPINEWORLD / LOCAL QA</p><h1>At arm’s length: the touch screen audit</h1><p>The same game view, before and after the layout patch. Each column uses its labelled CSS viewport with touch input enabled. Select an image to inspect it. Physical devices, browser chrome and device speed are not simulated. Cards labelled “Fixture” are staged layouts from the game’s UI renderers, not playthroughs.</p></header><nav aria-label="Screens">']
 for i,title in enumerate(rows):out.append(f'<a href="#screen{i}">{escape(title.replace("-"," "))}</a>')
 out+=['</nav>'];tot=0
 for i,(title,sz) in enumerate(rows.items()):
  out.append(f'<section id="screen{i}"><h2>{i+1}. {escape(title.replace("-"," "))}</h2><article>')
  for w,h in [(375,812),(812,375),(1024,1366),(1366,1024),(1600,900)]:
   out.append(f'<figure><figcaption><b>{w} × {h}</b> · touch</figcaption>')
   for tag in ['before','after','current']:
    if (w,h,tag) not in sz:continue
    shot=source/f'{tag}_{title}_{w}x{h}.jpg'
    if not shot.exists():continue
    key=store_image(shot);caption=tag.capitalize()
    out.append(f'<small>{caption}</small><button aria-label="Enlarge {escape(title)}, {w} by {h}, {caption}"><img loading="lazy" alt="{escape(title)}, {w} by {h}, {caption}" data-shot="{key}"></button>')
    tot+=1
   out.append('</figure>')
  out.append('</article></section>')
 out.append('<script id="shots" type="application/json">'+json.dumps(assets,separators=(',',':'))+'</script>')
 out.append("""<dialog id="viewer"><h2></h2><img alt=""><form method="dialog"><button type="submit">Close</button></form></dialog><script>const shots=JSON.parse(document.querySelector('#shots').textContent);for(const i of document.querySelectorAll('img[data-shot]'))i.src=shots[i.dataset.shot];document.addEventListener('click',e=>{let b=e.target.closest('figure button');if(!b)return;let v=document.querySelector('#viewer'),i=b.querySelector('img');v.querySelector('h2').textContent=i.alt;v.querySelector('img').src=i.src;v.querySelector('img').alt=i.alt;v.showModal()})</script></html>""")
 dest.write_text(''.join(out),encoding='utf8');print(f'{len(rows)} screens, {tot} frames: {dest.stat().st_size} bytes')
if __name__=='__main__':report(Path(sys.argv[1]),Path(sys.argv[2]))
