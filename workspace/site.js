import {actor,json} from './common.js'
import {api} from './api.js'
import {mcp} from './mcp.js'

// Only for a workspace-restricted Sites deployment. Sites authenticates
// members at its gateway and provides the scoped identifier. A separate
// host must use the trusted identity adapter in workspace/api.js instead.
function member(request){
  return {...actor(request),member:true}
}
export function gameSite(index,assets){
  return {async fetch(request,env){
    const path=new URL(request.url).pathname
    if(path==='/mcp')return mcp(request,env.DB)
    if(!request.headers.get('oai-authenticated-user-id'))return json({error:'Workspace sign-in required.'},401)
    if(path.startsWith('/api/'))return api(request,env.DB,member)
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
    const home=path==='/'||path==='/index.html'
    const asset=home?index:assets[path]
    if(!asset)return new Response('Not found',{status:404})
    const headers={
      'Content-Type':asset.type,
      'Cache-Control':home?'private, no-cache':'private, max-age=3600, must-revalidate',
      'ETag':asset.etag,
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'same-origin'
    }
    if(request.headers.get('if-none-match')===asset.etag)return new Response(null,{status:304,headers})
    if(request.method==='HEAD')return new Response(null,{headers})
    // Decode just the requested mountain, texture or font. The game loads
    // the current range first and releases the old one when changing runs.
    const data=home?asset.content:Uint8Array.fromBase64?Uint8Array.fromBase64(asset.content):
      Uint8Array.from(atob(asset.content),c=>c.charCodeAt(0))
    return new Response(data,{headers})
  }}
}
