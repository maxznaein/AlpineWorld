// Bundle the existing WebGL game, workspace APIs and compressed textures
// as one Worker module. No personal Site identity goes into a game ZIP.
import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFile,readdir,mkdir,copyFile,writeFile,access} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
execFileSync(process.execPath,['tools/build.mjs','--workspace'],{stdio:'inherit'})
const present=async name=>access(name).then(()=>true,()=>false)
const pack=async(name,type)=>{
  const data=await readFile('build/'+name)
  const etag='"'+createHash('sha256').update(data).digest('hex').slice(0,32)+'"'
  return {type,etag,content:data.toString(name==='index.html'?'utf8':'base64')}
}
const index=await pack('index.html','text/html; charset=utf-8'),assets={}
// The PNG is the home-screen icon index.html links for iOS.
const types={webp:'image/webp',woff2:'font/woff2',png:'image/png',bin:'application/octet-stream'}
for(const folder of ['assets','fonts']){
  for(const name of (await readdir('public/'+folder)).sort()){
    const type=types[name.split('.').pop()]
    if(!type)continue
    const path=folder+'/'+name
    assets['/'+path]=await pack(path,type)
  }
}
const {outputFiles}=await build({
  bundle:true,format:'esm',target:'es2022',platform:'browser',minify:true,write:false,
  stdin:{contents:`import {gameSite} from './workspace/site.js'
    export default gameSite(${JSON.stringify(index)},${JSON.stringify(assets)})`,
    resolveDir:process.cwd(),loader:'js'}
})
const worker=outputFiles[0].contents
await mkdir('dist/server',{recursive:true})
await writeFile('dist/server/index.js',worker)
await mkdir('dist/drizzle',{recursive:true})
for(const path of (await readdir('drizzle')).filter(name=>name.endsWith('.sql')).sort()){
  await copyFile('drizzle/'+path,'dist/drizzle/'+path)
}
if(await present('.openai/hosting.json')){
  const manifest=JSON.parse(await readFile('.openai/hosting.json','utf8'))
  if(!manifest.project_id||manifest.static||manifest.d1!=='DB'||!manifest.capabilities.includes('mcp'))throw Error('Use a worker project with DB and MCP enabled.')
  await mkdir('dist/.openai',{recursive:true})
  await copyFile('.openai/hosting.json','dist/.openai/hosting.json')
}
console.log('Workspace Worker with '+Object.keys(assets).length+' embedded resources, '+(gzipSync(worker).length/1048576).toFixed(2)+' MiB compressed.')
