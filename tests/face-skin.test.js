import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {faceMaterial} from '../src/rider.js'

test('the skin of a bare face reaches every part of the shader it needs',()=>{
  const {vertexShader,fragmentShader}=T.ShaderLib.standard,shader={uniforms:{},vertexShader,fragmentShader}
  faceMaterial('#d9a27f','#4a3227').onBeforeCompile(shader)
  assert.equal(shader.uniforms.faceSkin.value.getHexString(),'d9a27f')
  assert.equal(shader.uniforms.faceHair.value.getHexString(),'4a3227')
  assert.match(shader.vertexShader,/vFace=position/)
  for(const part of ['faceNear=','float oily','float pore'])assert.ok(shader.fragmentShader.includes(part),part)
})
