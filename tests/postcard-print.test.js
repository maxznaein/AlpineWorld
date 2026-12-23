import test from 'node:test'
import assert from 'node:assert/strict'
import {cardStyles,cardCaption,postmark,printLayout,printPostcard} from '../src/postcard-print.js'
const mock=()=>{
  const draws=[],texts=[],fills=[],ctx={
    fillRect(...a){fills.push([this.fillStyle,...a])},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(){},
    drawImage(...a){draws.push(a)},fillText(...a){texts.push(a)},measureText(t){return{width:Array.from(t).length*(Number(this.font?.match(/(\d+)px/)?.[1])||20)*.84}}
  }
  return {canvas:{getContext:()=>ctx},draws,texts,fills}
}
test('captions keep Unicode code points, collapse input to one line and limit it',()=>{
  assert.equal(cardCaption('  Cafe\u0301\n雪\t⛷  '),'Café 雪 ⛷')
  assert.equal(cardCaption('A\u202eB\u0007C'),'A B C')
  assert.equal(Array.from(cardCaption('🏔'.repeat(140))).length,96)
  assert.equal(cardCaption(null),'')
})
test('postmark is stable across locale / time zones and malformed timestamps',()=>{
  assert.equal(postmark(Date.UTC(2026,0,3,23)), '03 JAN 2026')
  for(const t of [-2,null,'2026-12-22',NaN,Infinity,9e15])assert.equal(postmark(t),'UNDATED')
})
test('whole portrait, landscape, square and panoramic frames fit without cropping',()=>{
  for(const [w,h] of [[403,874],[1920,1080],[900,900],[32000,55],[20,3000]]){
    const l=printLayout(w,h),[x,y,iw,ih]=l.photo
    assert.ok(l.width<=1500&&l.height<2300);assert.ok(x>=l.margin-1e-8&&y>=l.top-1e-8)
    assert.ok(x+iw<=l.width-l.margin+1e-8&&y+ih<=l.top+l.frameHeight+1e-8)
    assert.ok(Math.abs(iw/ih-w/h)<1e-8)
  }
  for(const w of [null,0,NaN,Infinity])assert.throws(()=>printLayout(w,600))
})
test('three distinct paper treatments print the source photograph once and print metadata',()=>{
  const colors=new Set()
  for(const {id} of cardStyles){
    const {canvas,texts,draws,fills}=mock(),pic={naturalWidth:1920,naturalHeight:1080}
    const got=printPostcard(canvas,pic,{mountain:'Tarnholt',course:'Lake run',at:0,caption:'A quiet chair.',style:id})
    assert.equal(got,canvas);assert.equal(draws.length,1);assert.equal(draws[0].length,5);assert.equal(draws[0][0],pic)
    const s=texts.map(t=>t[0]);assert.ok(['Tarnholt','Lake run','01 JAN 1970','A quiet chair.'].every(v=>s.includes(v)));colors.add(fills[0][0])
  }
  assert.equal(colors.size,3)
})
test('unbroken long captions remain inside the paper and unknown styles fall back',()=>{
  for(const [w,h] of [[550,1100],[1600,900]]){
    const {canvas,texts}=mock();printPostcard(canvas,{width:w,height:h},{caption:'山'.repeat(96),style:'constructor'})
    assert.equal(texts.filter(([t])=>/^山+$/.test(t)).map(([t])=>t).join(''),'山'.repeat(96))
    for(const [,x,y] of texts)assert.ok(x>=0&&x<=canvas.width&&y>0&&y<canvas.height)
    assert.ok(texts[0][0].includes('FIELD JOURNAL'))
  }
})
