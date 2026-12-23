import test from 'node:test'
import assert from 'node:assert/strict'
import {settings,voiceChoices} from '../src/ui.js'

test('voices and subtitles: on for an old save, kept as saved, never both off',()=>{
  const on={voices:true,subtitles:true,voiceVolume:1}
  for(const old of [undefined,null,{},{sound:true,volume:.4},{voices:'no',subtitles:0,voiceVolume:'loud'}])assert.deepEqual(voiceChoices(old),on)
  assert.deepEqual(voiceChoices({voices:true,subtitles:false,voiceVolume:.3}),{voices:true,subtitles:false,voiceVolume:.3})
  assert.deepEqual(voiceChoices({voices:false,subtitles:false,voiceVolume:7}),{voices:false,subtitles:true,voiceVolume:1})
})
test('the settings page shows them, and says why subtitles stay on',()=>{
  const page=more=>settings({camera:'follow',quality:'high',sound:true,...voiceChoices(more),})
  assert.match(page({voiceVolume:.3}),/data-do="set:voices" role="switch" aria-checked="true"[^]*id="voiceVolume"[^>]*value="30"[^]*data-do="set:subtitles" role="switch" aria-checked="true"/)
  const off=page({voices:false})
  assert.doesNotMatch(off,/id="voiceVolume"/)
  assert.match(off,/data-do="set:subtitles" role="switch" aria-checked="true"[^]*Subtitles stay on while voices are off/)
})
