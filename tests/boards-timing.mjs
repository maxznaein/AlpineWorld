// Opt-in browser timing check; not part of npm test. Run npm ci in both
// checkouts. Use a saved, known-good revision as the comparison on each device:
//   node tests/boards-timing.mjs --baseline <path-to-known-good>
// Open the printed localhost URL on desktop, keep it foreground, and click Run.
// For a real phone: add --lan, use the printed LAN URL in the phone browser on
// the same trusted Wi-Fi, and stop the server afterwards (Ctrl+C). No publishing.
// Omit --baseline to record times only. Don't run alongside the full suite.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {networkInterfaces} from 'node:os'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {build} from 'esbuild'

const {values}=parseArgs({options:{
  baseline:{type:'string'},lan:{type:'boolean'},port:{type:'string',default:'8788'}
}})
const port=Number(values.port)
if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid --port')
const candidate=fileURLToPath(new URL('..',import.meta.url))
const baseline=values.baseline?resolve(values.baseline):null

// Each timed sample opens the real board using its production styles and DOM,
// with a fresh in-memory save. It measures synchronous open and layout, not
// WebGL, the next paint, or the total time for background medals to arrive.
const sample=String.raw`
import {act} from './src/boards-view.js'
import {mountains} from './src/trails.js'

;(async()=>{
  try{
    const n=mountains.findIndex(m=>m.id==='lumiere'),route=4,mode='race'
    if(n<0)throw Error('The known workload needs Lumière')
    const tune=[mountains[n].snow,100,100,100,100,100,100].join('.')
    const days=['0-0','0-1','1-2','2-3','3-4','4-0','1-1','2-2','3-3','4-4']
    const saves=new Map(days.map((d,i)=>[
      'aw2.best.lumiere.'+route+'.race.0.'+(i%2)+'.'+tune+'.day'+d,String(80+i)
    ]))
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:k=>saves.get(k)??null,setItem:(k,v)=>saves.set(k,String(v)),
      get length(){return saves.size},key:i=>[...saves.keys()][i]??null
    }})
    const pop=document.querySelector('#pop')
    await Promise.all(['600 16px Manrope','italic 800 16px Display','700 16px Stats'].map(f=>document.fonts.load(f)))
    await new Promise(requestAnimationFrame)
    const start=performance.now()
    act('boards','',null,{dialogs:[],course:{mountain:n,route},mode,board:false,pop,overlay:html=>{pop.innerHTML=html}})
    pop.querySelector('.boards')?.getBoundingClientRect()
    const ms=performance.now()-start
    const rows=pop.querySelectorAll('.bd-row').length
    pop.replaceChildren() // These rows no longer need background rides.
    if(rows!==10)throw Error('Expected ten leaderboard rows, got '+rows)
    parent.postMessage({type:'alpine-boards-timing',ms},location.origin)
  }catch(e){
    parent.postMessage({type:'alpine-boards-timing',error:String(e)},location.origin)
  }
})()
`

async function samplePage(root){
  const [{outputFiles},css]=await Promise.all([
    build({absWorkingDir:root,stdin:{contents:sample,resolveDir:root},
      bundle:true,format:'iife',platform:'browser',target:'safari15',minify:true,write:false}),
    readFile(resolve(root,'src/style.css'),'utf8')
  ])
  let styles=css
  for(const font of ['barlow','brand','manrope','stats']){
    const contents=await readFile(resolve(root,'public/fonts',font+'.woff2'))
    styles=styles.replaceAll('./fonts/'+font+'.woff2','data:font/woff2;base64,'+contents.toString('base64'))
  }
  return '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+
    styles.replace(/<\/style/gi,'<\\/style')+'</style><main><div id="pop"></div></main><script>'+
    outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>'
}

const controller=String.raw`
const button=document.querySelector('#run'),output=document.querySelector('#output')
const comparing=document.body.dataset.comparing==='yes',samples=9
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
const ms=x=>x.toFixed(2)+' ms'
function sample(kind){
  return new Promise((ok,fail)=>{
    const frame=document.createElement('iframe')
    frame.title='Leaderboard timing sample'
    frame.setAttribute('aria-hidden','true')
    const done=(result,error)=>{
      clearTimeout(timeout)
      removeEventListener('message',received)
      frame.remove()
      if(error)fail(Error(error));else ok(result)
    }
    const received=e=>{
      if(e.origin!==location.origin||e.source!==frame.contentWindow||e.data?.type!=='alpine-boards-timing')return
      const {ms,error}=e.data
      done(ms,error||(!Number.isFinite(ms)||ms<0?'Invalid timing sample':''))
    }
    const timeout=setTimeout(()=>done(null,'A sample did not respond. Keep this page in the foreground and try again.'),60000)
    addEventListener('message',received)
    frame.src='/'+kind
    document.body.append(frame)
  })
}
button.addEventListener('click',async()=>{
  button.disabled=true;delete output.dataset.result
  const a=[],b=[],delta=[]
  try{
    for(let i=0;i<samples;i++){
      output.textContent='Measuring '+(i+1)+' / '+samples+'…'
      if(document.visibilityState!=='visible')throw Error('Keep the benchmark in the foreground.')
      if(!comparing)b.push(await sample('candidate'))
      else{
        // Alternate within pairs to reduce warm-up and heat/load drift.
        if(i%2){b.push(await sample('candidate'));a.push(await sample('baseline'))}
        else {a.push(await sample('baseline'));b.push(await sample('candidate'))}
        delta.push(b.at(-1)-a.at(-1))
      }
    }
    if(document.visibilityState!=='visible')throw Error('Keep the benchmark in the foreground.')
    const candidate=median(b)
    const lines=['Candidate median: '+ms(candidate),'Candidate samples: '+b.map(ms).join(', ')]
    if(!comparing){
      output.dataset.result='measurement'
      lines.unshift('Measurement only; no baseline supplied.')
    }else{
      const baseline=median(a),change=median(delta),limit=Math.max(5,baseline*.25)
      const state=!baseline||!candidate?'inconclusive':change>limit?'regression':'pass'
      output.dataset.result=state
      lines.unshift(state==='regression'?'Timing regression flagged.':state==='pass'?
        'No timing regression flagged.':'Timing was below this browser’s useful resolution.')
      lines.push('Baseline median: '+ms(baseline),'Baseline samples: '+a.map(ms).join(', '),
        'Median paired change: '+ms(change),'Flag threshold: '+ms(limit)+' slower')
    }
    output.textContent=lines.join('\n')
  }catch(e){output.dataset.result='error';output.textContent=String(e)}
  finally{button.disabled=false}
})
`
const pages=new Map([
  ['/', '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>AlpineWorld leaderboard timing</title>'+
    '<style>body{font:1rem system-ui;margin:1.2rem}pre{white-space:pre-wrap}iframe{position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none}</style>'+
    '<body data-comparing="'+(baseline?'yes':'no')+'"><h1>Leaderboard timing</h1>'+
    '<p>Cold opening and laying out ten earlier-line snow-report rows. Keep this page in the foreground while it runs.</p>'+
    '<button type="button" id="run">Run timing check</button><pre id="output" aria-live="polite"></pre><script>'+controller+'</script>'],
  ['/candidate', await samplePage(candidate)]
])
if(baseline)pages.set('/baseline',await samplePage(baseline))
const server=createServer((req,res)=>{
  const page=req.method==='GET'&&pages.get(req.url)
  res.writeHead(page?200:404,{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Content-Security-Policy':"default-src 'none'; frame-src 'self'; frame-ancestors 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:"
  })
  res.end(page||'Not found')
})
server.listen(port,values.lan?'0.0.0.0':'127.0.0.1',()=>{
  const actual=server.address().port
  console.log('Desktop: http://127.0.0.1:'+actual+'/')
  if(values.lan)for(const a of Object.values(networkInterfaces()).flat())
    if(a?.family==='IPv4'&&!a.internal)console.log('Phone (same trusted Wi-Fi): http://'+a.address+':'+actual+'/')
})
