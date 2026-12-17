import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
test('The hosted site serves every file its page links, the home-screen icon included',async()=>{
  execFileSync(process.execPath,['tools/site-build.mjs'],{cwd:root,stdio:'pipe'})
  const site=(await import(pathToFileURL(root+'dist/server/index.js').href+'?'+Date.now())).default
  const page=await readFile(root+'build/index.html','utf8')
  const links=[...page.matchAll(/(?:href|src)="((?:assets|fonts)\/[^"]+)"/g)].map(m=>m[1])
  assert.ok(links.includes('assets/apple-touch-icon.png'))
  const types={png:'image/png',webp:'image/webp',woff2:'font/woff2'}
  for(const path of links){
    const res=await site.fetch(new Request('https://game.example/'+path,{headers:{'oai-authenticated-user-id':'t'}}),{})
    assert.equal(res.status,200,path)
    assert.equal(res.headers.get('content-type'),types[path.split('.').pop()],path)
    const body=new Uint8Array(await res.arrayBuffer())
    assert.deepEqual(body,new Uint8Array(await readFile(root+'public/'+path)),path)
  }
})
