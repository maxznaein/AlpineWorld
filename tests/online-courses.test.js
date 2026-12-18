// The online service is not redeployed with the client: workspace/rooms.js
// and workspace/resort-*.js build a course with the makeCourse they were
// shipped with and check only its length and its number of gates. So for
// every course the service can host (nine mountains, five routes, every mode
// and the tunings at their limits) those two must stay what 2.9 built,
// whatever shape the run itself has. The fixture was made from 2.9.0 before
// any run was reshaped.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {makeCourse} from '../src/trails.js'
import {modes,peakCount,routeCount,validCourse} from '../src/config.js'

const fixture=JSON.parse(readFileSync(new URL('./fixtures/online-courses.json',import.meta.url)))
test('every course the online service can host keeps its 2.9 length and gate count',()=>{
  assert.deepEqual(Object.keys(fixture.courses.defaults).sort(),Object.keys(modes).sort())
  let n=0
  for(const [name,patch] of Object.entries(fixture.tunings))for(const mode of Object.keys(modes))for(let m=0;m<peakCount;m++)for(let r=0;r<routeCount;r++){
    assert.ok(validCourse(m+'-'+r))
    const c=makeCourse(m,r,patch,mode)
    assert.deepEqual([c.length,c.gates.length],fixture.courses[name][mode][m][r],`${name} ${mode} ${m}-${r}`)
    n++
  }
  assert.equal(n,13*8*45)
})
