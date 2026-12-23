// Lets the game install as an app and open with no connection.
// Network first: a new build always wins when online; the last good copy is used offline.
const CACHE='alpineworld-v1'
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
  const r=e.request
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return   // saves, rooms and other hosts are never cached
  e.respondWith(fetch(r).then(res=>{
    if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(r,copy))}
    return res
  }).catch(()=>caches.match(r,{ignoreSearch:true}).then(hit=>hit||Response.error())))
})
