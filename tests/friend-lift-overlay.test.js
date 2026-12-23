import {test} from 'node:test'
import assert from 'node:assert/strict'
import {liftOverlay} from '../src/friend-lift-ui.js'
import {tarnholt} from '../src/open-mountain.js'
// This is a pure UI state test; browser runs separately use actual DOM hit tests.
class El{
 constructor(){this.children=[];this.dataset={};this.classList={toggle(){}}}
 setAttribute(){} append(x){x.remove();this.children.push(x);x.parentNode=this} replaceChildren(...xs){for(const x of [...this.children])x.remove();for(const x of xs)this.append(x)}
 remove(){if(!this.parentNode)return;const p=this.parentNode;p.children=p.children.filter(x=>x!==this);this.parentNode=null}
 get childElementCount(){return this.children.length}
 querySelector(q){return q==='.roam-base .actions-list'?this.village||null:null}
}
const setup=(fn)=>{
 const orig=globalThis.document;globalThis.document={createElement:()=>new El()}
 try{const view=new El(),pop=new El(),route=tarnholt.lifts[0],rider={d:route.board[0],x:route.board[1],contact:true,speed:1}
 const opts={screen:'ride',view,pop,rider,room:{course:{open:'tarnholt',mode:'free'},self:1,starts:10,players:[{slot:1,active:true},{slot:2,active:true,alias:'Pine'}]},now:20,c:{open:true}}
 fn(liftOverlay(),opts)}finally{if(orig===undefined)delete globalThis.document;else globalThis.document=orig}
}
test('at the native gondola gate, the village sheet keeps the board and cancel actions accessible',()=>setup((v,q)=>{
 q.pop.village=new El();q.pop.append(q.pop.village)
 v.show(q);const box=q.pop.village.children[0];assert.equal(box.children[1].dataset.do,'together-board:gondola')
 q.room.friendLift={kind:'gondola',seats:[1],terminal:false};v.show(q)
 assert.equal(box.children[1].dataset.do,'together-cancel')
 q.room.friendLift={kind:'gondola',seats:[2],terminal:false};v.show(q)
 assert.equal(box.children[1].textContent,'Join on the Tarnholt Gondola')
}))
test('ordinary dialogs, open phone, out-of-range and a rider alone never gain a shared gate',()=>setup((v,q)=>{
 q.pop.append(new El());v.show(q);assert.equal(q.view.childElementCount,0)
 q.pop.replaceChildren();q.phoneOpen=true;v.show(q);assert.equal(q.view.childElementCount,0)
 q.phoneOpen=false;q.rider.x+=90;v.show(q);assert.equal(q.view.childElementCount,0)
 q.rider.x-=90;q.room.players[1].active=false;v.show(q);assert.equal(q.view.childElementCount,0)
}))
test('braking hint instead of boarding when moving too fast, airborne, fallen or down',()=>setup((v,q)=>{
 for(const change of [{speed:5.51},{contact:false},{crash:true},{down:true}]){
  const old={...q.rider};Object.assign(q.rider,change);v.show(q)
  assert.equal(q.view.children[0].children.length,1);assert.match(q.view.children[0].children[0].textContent,/Slow to a stop/);q.rider=old
 }
}))
