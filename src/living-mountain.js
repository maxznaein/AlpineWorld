import {clearNightResort,updateNightResort} from './night-resort-scene.js'
import {updateShore,clearShore} from './side-water.js'
import {updateAnimals} from './wild-animals.js'
import {updateBirds} from './wild-birds.js'
import {updateSky} from './wild-sky.js'
import {clearCold,updateCold} from './cold-skier.js'

export function updateLiving(world,r,freeze){
  updateShore(world,freeze)
  updateAnimals(world,r,freeze)
  updateBirds(world,r,freeze)
  updateSky(world,r,freeze)
  updateCold(world,r,freeze)
  updateNightResort(world,r,freeze)
}

export function clearLiving(world){
  clearNightResort(world)
  clearShore(world)
  if(!world.localCold||world.cut)clearCold(world)
  world.animals?.dispose()
  world.animals=null
  world.birds?.dispose()
  world.birds=null
  world.skyTraffic?.dispose()
  world.skyTraffic=null
}
