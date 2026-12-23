import test from 'node:test'
import assert from 'node:assert/strict'
import {ride,aperture,shots} from '../src/audio-mix.js'
import {MountainSound} from '../src/audio.js'
const rider={speed:18,contact:true,edge:.72,load:1.7,carve:.7,slip:.07,rough:.3,d:5}
test('powder pockets follow position, with a deeper push from a board and no snow in flight',()=>{
 const soft={...rider,soft:1,sink:.2}
 const a=ride(soft),b=ride({...soft,board:true}),c=ride({...soft,d:8})
 assert.ok(b.hush[1]<a.hush[1]&&b.hush[0]>a.hush[0])
 assert.notEqual(a.hush[0],c.hush[0]);assert.deepEqual(a.hush,ride({...soft,time:10}).hush)
 const air=ride({...soft,contact:false})
 for(const k of ['carve','ice','hiss','hush','body'])assert.equal(air[k][0],0)
})
test('hard ski chatter is faster than a board chatter and releases when the edge unloads',()=>{
 const hard={...rider,ice:1}
 assert.ok(ride(hard).chatter>ride({...hard,board:true}).chatter)
 assert.equal(ride({...hard,edge:0}).chatter,ride({...hard,edge:0,board:true}).chatter)
})
test('hard ski falls rattle twice; a board makes one knock; deep powder or a slow tip-over does not rattle',()=>{
 const count=o=>shots('fall',0,{...rider,...o}).filter(k=>k[0]==='clip'&&k[1]==='knock').length
 assert.equal(count({ice:1}),2);assert.equal(count({ice:1,board:true}),1)
 assert.equal(count({speed:0}),0);assert.equal(count({soft:1,sink:.2}),0)
})
test('door seal follows the occupied gondola only; chair, station and missing pose remain open',()=>{
 for(const [inside,open,want] of [[true,0,0],[true,.4,.4],[true,2,1],[true,undefined,1],[false,0,1]])assert.equal(aperture(inside,open),want)
})
test('a replacement dialogue cancels scheduled fades when the listener skips quickly',()=>{
 const s=new MountainSound(true,{}),got=[]
 s.ctx={currentTime:4};s.fx={gain:{cancelAndHoldAtTime:t=>got.push(t),setTargetAtTime:(...a)=>got.push(a)}}
 s.releaseDialogue();assert.deepEqual(got,[4,[1,4,.30]])
})
