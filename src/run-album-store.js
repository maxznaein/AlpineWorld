// Private run photographs. No network, game save keys or handset camera roll.
// Transactions enforce both limits across tabs; reaching them never deletes another picture.
export const albumLimit=24, albumBudget=24*1024*1024, entryBudget=2*1024*1024
export const albumDB='AlpineWorld-Run-Album'
const kind=b=>b instanceof Blob && b.type==='image/jpeg' && b.size>0
export function label(value,limit=72){
  return typeof value==='string'?Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f]/gu,' ').replace(/\s+/gu,' ').trim()).slice(0,limit).join(''):''
}
export function scaled(w,h,edge){
  if(![w,h,edge].every(Number.isFinite)||Math.min(w,h,edge)<1)throw Error('Invalid photograph dimensions.')
  const ratio=Math.min(1,edge/Math.max(w,h));return [Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio))]
}
export function fitsAlbum(entries,bytes){
  if(entries.length>=albumLimit||entries.reduce((sum,e)=>sum+e.bytes,0)+bytes>albumBudget)
    throw Error('Album is full. Delete a photo to make space; your PNG download is separate.')
  if(!Number.isFinite(bytes)||bytes<=0||bytes>entryBudget)throw Error('Photo is too large for the album.')
}
export function runAlbum(dbFactory){
  async function access(mode,fn){
    if(!dbFactory)throw Error('Local album storage unavailable.')
    return new Promise((resolve,reject)=>{
      const request=dbFactory.open(albumDB,1);let closed=false
      request.onupgradeneeded=()=>request.result.createObjectStore('shots',{keyPath:'id',autoIncrement:true})
      request.onerror=()=>reject(request.error)
      request.onblocked=()=>{closed=true;reject(Error('Close other album tabs and try again.'))}
      request.onsuccess=()=>{
        const db=request.result;if(closed){db.close();return}
        db.onversionchange=()=>db.close()
        try{
          const tx=db.transaction('shots',mode),store=tx.objectStore('shots')
          let result,error
          tx.oncomplete=()=>{db.close();resolve(result)}
          tx.onabort=()=>{db.close();reject(error||tx.error||Error('Photo was not saved.'))}
          fn(store,r=>{result=r},e=>{error=e;tx.abort()})
        }catch(e){db.close();reject(e)}
      }
    })
  }
  return {
    list:()=>access('readonly',(store,done)=>{store.getAll().onsuccess=e=>done(e.target.result.sort((a,b)=>b.at-a.at||b.id-a.id))}),
    save:shot=>access('readwrite',(store,done,fail)=>{
      store.getAll().onsuccess=e=>{try{
        if(!kind(shot.photo)||!kind(shot.thumb))throw Error('Invalid album photograph.')
        const bytes=shot.photo.size+shot.thumb.size;fitsAlbum(e.target.result,bytes)
        const row={photo:shot.photo,thumb:shot.thumb,bytes,mountain:label(shot.mountain)||'Mountain',course:label(shot.course)||'Free ski',
          at:Number.isSafeInteger(shot.at)&&shot.at>=0&&shot.at<=8640000000000000?shot.at:Date.now()}
        store.add(row).onsuccess=e=>done(e.target.result)
      }catch(err){fail(err)}}
    }),
    remove:id=>access('readwrite',(store,done)=>{store.delete(id).onsuccess=()=>done(true)}),
    postcard:(id,recipe)=>access('readwrite',(store,done,fail)=>{
      store.get(id).onsuccess=e=>{if(!e.target.result){fail(Error('This photo is no longer in the album.'));return}
        const row=e.target.result;row.card={style:label(recipe.style,16),caption:label(recipe.caption,96)}
        store.put(row).onsuccess=()=>done(row.card)
      }
    })
  }
}
function jpeg(img,edge){
  const c=document.createElement('canvas');[c.width,c.height]=scaled(img.naturalWidth,img.naturalHeight,edge)
  const ctx=c.getContext('2d');if(!ctx)throw Error('Photo conversion unavailable.')
  ctx.fillStyle='#091321';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height)
  return new Promise((ok,no)=>c.toBlob(b=>kind(b)?ok(b):no(Error('Photo conversion failed.')),'image/jpeg',edge>400?.88:.75))
}
export async function albumImage(detail,mountainName){
  if(typeof detail?.image!=='string'||!detail.image.startsWith('data:image/png;base64,')||detail.image.length>64*1024*1024)
    throw Error('Not a local Photo Studio PNG.')
  const img=new Image();img.src=detail.image;await img.decode()
  const [photo,thumb]=await Promise.all([jpeg(img,1600),jpeg(img,320)])
  return {photo,thumb,at:detail.at,mountain:mountainName||detail.mountain,course:detail.course}
}
