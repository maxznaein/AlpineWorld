import test from 'node:test'
import assert from 'node:assert/strict'
import {directoryNeighbour} from '../src/map-directory.js'
test('the 12-piste two-column catalogue follows the key direction without changing the order of entries',()=>{
  assert.equal(directoryNeighbour(0,12,2,'ArrowDown'),2)
  assert.equal(directoryNeighbour(7,12,2,'ArrowUp'),5)
  assert.equal(directoryNeighbour(10,12,2,'ArrowRight'),11)
  assert.equal(directoryNeighbour(11,12,2,'ArrowLeft'),10)
})
test('the single-column phone layout and boundary rows remain reachable',()=>{
  assert.equal(directoryNeighbour(-1,12,2,'ArrowDown'),0)
  assert.equal(directoryNeighbour(0,12,1,'ArrowDown'),1)
  assert.equal(directoryNeighbour(10,12,1,'ArrowDown'),11)
  assert.equal(directoryNeighbour(10,11,2,'ArrowDown'),10)
  assert.equal(directoryNeighbour(0,1,2,'ArrowUp'),0)
  assert.equal(directoryNeighbour(-1,0,1,'ArrowDown'),-1)
})
