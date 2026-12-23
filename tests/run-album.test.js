import test from 'node:test'
import assert from 'node:assert/strict'
import {scaled,fitsAlbum,label,albumLimit,albumBudget,entryBudget,runAlbum,albumImage,albumDB} from '../src/run-album-store.js'
import {paused} from '../src/ui.js'
import {makeCourse} from '../src/trails.js'
test('album uses separate persistent storage rather than modifying game or phone saves',async()=>{
 assert.equal(albumDB,'AlpineWorld-Run-Album')
 for(const key of ['list','save','remove','postcard'])await assert.rejects(runAlbum(null)[key](1),/unavailable/i)
})
test('image fitting preserves orientation and small native images',()=>{
 assert.deepEqual(scaled(3840,2160,1600),[1600,900])
 assert.deepEqual(scaled(390,844,320),[148,320])
 assert.deepEqual(scaled(122,80,320),[122,80])
 for(const w of [0,-11,NaN,Infinity])assert.throws(()=>scaled(w,200,120))
})
test('count limit never evicts old photos',()=>{
 const rows=Array.from({length:albumLimit},()=>({bytes:64}))
 assert.throws(()=>fitsAlbum(rows,20),/full/);assert.equal(rows.length,24)
 assert.doesNotThrow(()=>fitsAlbum(rows.slice(1),20))
})
test('byte limit and per-entry budget checked, including exact boundaries',()=>{
 assert.doesNotThrow(()=>fitsAlbum([{bytes:albumBudget-entryBudget}],entryBudget))
 assert.throws(()=>fitsAlbum([{bytes:albumBudget-1}],2),/full/)
 for(const bytes of [-1,0,NaN,Infinity,entryBudget+1])assert.throws(()=>fitsAlbum([],bytes))
})
test('run labels are bounded without splitting supplementary characters',()=>{
 assert.equal(label('  Suncrest\ttrail\x00  '),'Suncrest trail');assert.equal(label(null),'')
 assert.equal(label('🌨'.repeat(73)), '🌨'.repeat(72))
})
test('album importer ignores external URLs and non-PNGs before any decode',async()=>{
 for(const image of ['https://example.invalid/x.png','data:text/html,<x>','data:image/jpeg;base64,123',null])
   await assert.rejects(albumImage({image}),/Not a local Photo Studio PNG/)
})
test('pause keeps Photo mode and puts the journal alongside it',()=>{
 const html=paused(makeCourse(0,0))
 assert.match(html,/data-do="snapshot"/);assert.match(html,/data-do="album"/)
})
