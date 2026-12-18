// Local development only. One test seat per loopback port, no remote access.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {api} from './api.js'
export function database(path=':memory:'){
  const sqlite=new DatabaseSync(path)
  for(const name of ['0000_race_rooms','0001_studio','0002_resort'])
    sqlite.exec(readFileSync(new URL('../drizzle/'+name+'.sql',import.meta.url),'utf8'))
  const prepare=text=>({bind(...args){
    const stmt=sqlite.prepare(text)
    return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),
      run:()=>({meta:stmt.run(...args)}),execute(){return stmt.columns().length?this.all():this.run()}}
  }})
  return {prepare,batch(commands){
    sqlite.exec('BEGIN')
    try{const res=commands.map(c=>c.execute());sqlite.exec('COMMIT');return res}
    catch(e){sqlite.exec('ROLLBACK');throw e}
  },close:()=>sqlite.close()}
}
export function seat(db,port,folder='build'){
  const origin='http://127.0.0.1:'+port
  const dir=new URL('../'+folder+'/',import.meta.url)
  return createServer(async(req,res)=>{
    try{
      if(req.headers.host!==origin.slice(7))return res.writeHead(403).end()
      const path=req.url.split('?')[0]
      if(path.startsWith('/api/')){
        if(req.method!=='POST')return res.writeHead(405).end()
        let body=''
        req.setEncoding('utf8')
        for await(const chunk of req){body+=chunk;if(body.length>8192)return res.writeHead(413).end()}
        const response=await api(new Request(origin+path,{method:'POST',headers:req.headers,body}),db,
          ()=>({member:true,id:'local-'+port,label:'Rider '+port}))
        return res.writeHead(response.status,Object.fromEntries(response.headers)).end(await response.text())
      }
      const file=path==='/'?'index.html':path.slice(1)
      if(!/^(index\.html|(assets|fonts)\/[\w.-]+\.(webp|woff2))$/.test(file))return res.writeHead(404).end()
      const data=readFileSync(new URL(file,dir))
      res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html':file.endsWith('.webp')?'image/webp':'font/woff2'}).end(data)
    }catch{res.writeHead(500).end()}
  }).listen(port,'127.0.0.1',()=>console.log(origin))
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const db=database()
  for(const port of [4311,4312])seat(db,port,process.argv.includes('--test')?'test-build':'build')
}
