import {build,transform} from 'esbuild'
import fs from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const here=resolve(dirname(fileURLToPath(import.meta.url)),'..')
process.chdir(here)
const args=new Set(process.argv.slice(2))
const test=args.has('--test')
const bundle=async()=>{
  const target='es2021'
  const {outputFiles}=await build({entryPoints:['src/main.js'],bundle:true,write:false,minify:true,target,define:{__TEST__:test?'true':'false'},legalComments:'inline'})
  const code=outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
  let style=(await Promise.all(['style','resort','phone'].map(f=>fs.readFile('src/'+f+'.css','utf8')))).join('\n')
  const config=await fs.readFile('index.html','utf8')
  const shell=(css,script,js=code)=>config.replace('/* STYLES */',()=>css).replace('/* CONFIG */',()=>script).replace('/* GAME */',()=>js)
  const css=(await transform(style,{loader:'css',minify:true,target:'safari15'})).code
  const assets={}
  for(const path of await fs.readdir('public/assets')){
    if(path.endsWith('.webp'))assets[path]='data:image/webp;base64,'+(await fs.readFile('public/assets/'+path)).toString('base64')
  }
  assets['heads.bin']='data:application/octet-stream;base64,'+(await fs.readFile('public/assets/heads.bin')).toString('base64')
  for(const path of await fs.readdir('public/assets/voices'))assets['voices/'+path]='data:audio/mpeg;base64,'+(await fs.readFile('public/assets/voices/'+path)).toString('base64')
  let inline=css
  for(const path of await fs.readdir('public/fonts')){
    if(path.endsWith('.woff2'))inline=inline.replaceAll('./fonts/'+path,'data:font/woff2;base64,'+(await fs.readFile('public/fonts/'+path)).toString('base64'))
  }
  const out=test?'test-build':'build'
  await fs.mkdir(out,{recursive:true})
  // The single file carries its home-screen icon inside it, as it does everything else.
  const icon='data:image/png;base64,'+(await fs.readFile('public/assets/apple-touch-icon.png')).toString('base64')
  await fs.writeFile(out+'/AlpineWorld.html',shell(inline,'window.ALPINE_ASSETS='+JSON.stringify(assets)).replace('href="assets/apple-touch-icon.png"',()=>'href="'+icon+'"'))
  await fs.writeFile(out+'/index.html',shell(css,args.has('--workspace')?'window.ALPINE_WORKSPACE=true;':''))
  await fs.cp('public',out,{recursive:true})
  console.log('Built '+out+' with '+Object.keys(assets).length+' assets and '+Math.round(code.length/1024)+' KB of game code.')
}
await bundle()
if(args.has('--watch')){
  const {watch}=await import('node:fs')
  let timeout
  for(const path of ['src','public','index.html'])watch(path,{recursive:true},()=>{
    clearTimeout(timeout)
    timeout=setTimeout(()=>bundle().catch(console.error),180)
  })
}
