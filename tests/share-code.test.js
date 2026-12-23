import test from 'node:test'
import assert from 'node:assert/strict'
import {runCode,readRun,outfitCode,readOutfit,limit} from '../src/share-code.js'
import {colors,defaultSkier,defaultBoard} from '../src/rider.js'
import {choices} from '../src/looks.js'
import {fields,defaults} from '../src/config.js'
import {makeCourse,mountains} from '../src/trails.js'
import {recordKey,lastLineKey} from '../src/save.js'

const plain=runCode(0,1,defaults(mountains[0])),swap=(a,b)=>plain.replace(a,b)
test('a run code comes back as it went, for every run and at both ends of every slider',()=>{
  mountains.forEach((m,n)=>m.all.forEach((_,r)=>{
    for(const end of ['min','max']){
      const tuning=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f[end]])),code=runCode(n,r,tuning)
      assert.ok(code.length<=limit,code)
      assert.deepEqual(readRun('  '+code+'\n'),{n,r,tuning})
    }
  }))
})
test('anything else is refused with a reason, and says nothing was changed',()=>{
  const bad=[['',/Paste a code/],[null,/Paste a code/],['hello',/not a run code/],['x'.repeat(limit+1),/too long/],[plain+','+'a'.repeat(limit),/too long/],
    [plain+',speed=3',/does not know: “speed”/],[plain+',__proto__=3',/does not know/],[plain+',powder=3',/twice/],[plain.replace(',gates=100',''),/missing: “gates”/],
    [swap('trees=100','trees=abc'),/number for “trees”/],[swap('trees=100','trees=1e2'),/not valid/],[swap('trees=100','trees=-5'),/not valid/],[swap('trees=100','trees=0100'),/not valid/],
    [swap('trees=100','trees=100=1'),/not valid/],[swap('trees=100','trees='),/not valid/],[swap('trees=100','trees=102'),/Tree density .* outside/],[swap('trees=100','trees=999'),/outside/],
    [swap('vento-1','atlantis-1'),/does not have/],[swap('vento-1','vento-12'),/does not have/],[swap('vento-1','__proto__-1'),/does not have/],[plain+':x',/missing or changed/],['AWRUN1:vento-1',/missing or changed/],
    ['AWFIT1:skis:jacket=1',/outfit code\. Paste it under Rider/]]
  for(const [code,why] of bad)assert.throws(()=>readRun(code),e=>why.test(e.message)&&/Nothing was changed\.$/.test(e.message),String(code))
})
test('a tuned run has records of its own',()=>{
  const player={board:false,prefs:{assist:false}},stock=makeCourse(0,1,{},'free'),tuned=makeCourse(0,1,readRun(swap('pitch=100','pitch=115')).tuning,'free')
  assert.notEqual(recordKey(tuned,'free',player),recordKey(stock,'free',player))
  assert.notEqual(lastLineKey(tuned,false),lastLineKey(stock,false))
})
test('an outfit code comes back as it went, on skis and on a board, hair and body shape too',()=>{
  const last=Object.fromEntries(Object.entries({...colors,...choices}).map(([k,v])=>[k,v.length-1]))
  for(const board of [false,true])for(const look of [defaultSkier,defaultBoard,last,{...defaultSkier,hair:2,build:3}]){
    const code=outfitCode(board,look)
    assert.ok(code.length<=limit,code)
    assert.deepEqual(readOutfit(code),{board,look},'an old look gains no new keys')
  }
})
test('a bad outfit code is refused',()=>{
  const ok=outfitCode(false,defaultSkier)
  for(const [code,why] of [[ok.replace('jacket=0','jacket=99'),/“jacket” this game does not have/],[ok.replace('build=0','build=5'),/“build”/],[ok+',cape=1',/does not know: “cape”/],
    [ok.replace(',pack=0',''),/missing: “pack”/],[ok.replace('skis','sledge'),/neither skis/],[ok.replace('skin=0','skin=0.5'),/not valid/],[plain,/run code\. Paste it in Studio/],['',/Paste a code/]])
    assert.throws(()=>readOutfit(code),e=>why.test(e.message)&&/Nothing was changed\.$/.test(e.message),code)
})
