// TEST-ONLY. Append a small observer to an in-memory copy of the real entry.
// The shipped bundle, sources and saves are never written to.
import fs from 'node:fs/promises'
import {build} from 'esbuild'
import {resolve} from 'node:path'
const mainsrc=await fs.readFile('src/main.js','utf8')
const observer=await fs.readFile(new URL('./robot-probe.js',import.meta.url),'utf8')
const result=await build({stdin:{contents:mainsrc+'\n'+observer,sourcefile:'main.js',resolveDir:resolve('src')},bundle:true,write:false,target:'es2021',minify:true,define:{__TEST__:'true'}})
process.stdout.write(result.outputFiles[0].contents)
