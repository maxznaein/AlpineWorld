// Private-room descriptors carry a stable catalogue ID, never an atlas index or terrain.
import {openMountains} from './open-firnhallow.js'
export const friendMountain=id=>openMountains.find(m=>m.id===id)
// On a rendered course, open is a boolean and map holds the native catalogue entry.
// On the wire, open is the ID itself. An unknown ID is never another mountain.
export const courseMountain=c=>friendMountain(c?.open===true?c.map?.id:c?.open)
