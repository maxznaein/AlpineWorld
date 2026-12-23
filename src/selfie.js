// All pictures come from the game renderer, never a device camera.
import {Vector3,Quaternion} from 'three'
export const photoLimit=5
const valid=s=>s&&typeof s.image==='string'&&s.image.length<=240000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s.image)
export function nextAlbum(old,shot){
  if(!valid(shot))throw Error('Invalid photograph')
  return [shot,...(Array.isArray(old)?old.filter(valid):[])].slice(0,photoLimit)
}
// A single atomic IndexedDB record in a separate database. No game localStorage writes,
// even on quota errors. Only report success after the transaction commits.
export function photoAlbum(indexedDB){
  const access=(mode,update)=>new Promise((resolve,reject)=>{
    if(!indexedDB){reject(Error('Album storage unavailable'));return}
    const open=indexedDB.open('AlpineWorld-Handset-Photos',1)
    let blocked=false
    open.onupgradeneeded=()=>{open.result.createObjectStore('photos')}
    open.onblocked=()=>{blocked=true;reject(Error('Close other album tabs and retry'))}
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      if(blocked){db.close();return}
      try{const tx=db.transaction('photos',mode),os=tx.objectStore('photos'),read=os.get('album')
        let result
        tx.oncomplete=()=>{db.close();resolve(result)}
        tx.onabort=()=>{db.close();reject(tx.error||Error('Photo save cancelled'))}
        read.onsuccess=()=>{try{const entries=Array.isArray(read.result)?read.result.filter(valid).slice(0,photoLimit):[]
          result=update?update(entries):entries;if(update)os.put(result,'album')
        }catch(e){tx.abort();reject(e)}}
      }catch(e){db.close();reject(e)}
    }
  })
  return {list:()=>access('readonly'),save:s=>access('readwrite',a=>nextAlbum(a,s))}
}
// A tap requests a single render. Clone the camera rather than moving the game camera.
// Use the skier's own head/world transform, including child/board/lift scale.
export function takeFrame(world,selfie,doc){
  if(!world?.renderer||!world.camera||!world.scene)throw Error('No mountain view yet')
  const hero=world.rider,base=world.camera,cam=base.clone(),renderer=world.renderer,src=renderer.domElement
  const eyes=hero?.eyes
  if(selfie){
    if(!hero?.head||!hero.root.visible)throw Error('Selfies are available when your rider is in view')
    const head=hero.head.getWorldPosition(new Vector3()),q=hero.root.getWorldQuaternion(new Quaternion())
    const scale=hero.root.getWorldScale(new Vector3()).y
    cam.position.copy(head).add(new Vector3(.23,.15,-1.08).multiplyScalar(scale).applyQuaternion(q))
    cam.lookAt(head.clone().add(new Vector3(0,-.12*scale,0)));cam.fov=61;cam.zoom=1;cam.updateProjectionMatrix()
  }
  const out=doc.createElement('canvas');out.width=288;out.height=360
  const ctx=out.getContext('2d');if(!ctx)throw Error('Photo canvas unavailable')
  try{
    if(selfie&&eyes)hero.firstPerson(false)
    renderer.render(world.scene,cam)
    const w=Math.min(src.width,src.height*.8),h=w/.8
    ctx.drawImage(src,(src.width-w)/2,(src.height-h)/2,w,h,0,0,out.width,out.height)
    const shot={image:out.toDataURL('image/jpeg',.74),selfie:!!selfie}
    if(!valid(shot))throw Error('Picture could not be captured')
    return shot
  }finally{
    if(selfie&&eyes)hero.firstPerson(true)
    renderer.render(world.scene,base)
  }
}
