"""Create one compact, self-contained source and game handoff archive."""
from pathlib import Path
import sys,zipfile,hashlib
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1] if len(sys.argv)>1 else 'AlpineWorld.zip').resolve()
out.parent.mkdir(exist_ok=True,parents=True)
members=[(root/'build/AlpineWorld.html','AlpineWorld.html'),(root/'tools/serve.py','__main__.py')]
for name in ['.gitignore','README.md','HANDOFF.md','CLAUDE.md','package.json','package-lock.json','index.html']:
    members.append((root/name,name))
for folder in ['src','art','public','tools','tests','workspace','drizzle','docs']:
    for p in sorted((root/folder).rglob('*')):
        if p.is_symlink() or not p.is_file() or any(k in p.parts for k in ['node_modules','__pycache__','.git','dist']):continue
        if folder=='workspace' and p.suffix!='.js': continue
        if any(k.startswith('.') or k=='AW_DEM' for k in p.relative_to(root).parts):continue
        if p.suffix not in {'.js','.mjs','.py','.cpp','.txt','.md','.webp','.woff2','.css','.json','.sql','.html','.svg','.jpg','.png'}:continue
        members.append((p,p.relative_to(root).as_posix()))
hashes=[]
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=8) as z:
    for path,name in members:
        data=path.read_bytes()
        hashes.append(hashlib.sha256(data).hexdigest()+'  '+name)
        z.writestr(name,data)
    z.writestr('SHA256SUMS.txt','\n'.join(hashes)+'\n')
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None and len(z.namelist())==len(members)+1
print(f'{out.name} · {len(members)} files plus checksums · {out.stat().st_size/1048576:.2f} MiB')
