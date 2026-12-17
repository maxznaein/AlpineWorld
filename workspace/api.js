import {ApiProblem,demand,json} from './common.js'
import {manageRoom} from './rooms.js'
import {manageResort,isResort} from './resorts.js'
import {collaborate} from './studio.js'

// Identity is supplied by a private service binding, never by browser headers.
export async function api(request,db,identify){
  try{
    const url=new URL(request.url)
    demand(request.method==='POST' && request.headers.get('origin')===url.origin &&
      request.headers.get('content-type')==='application/json','Use the same site.',403)
    const user=await identify(request)
    demand(user?.member===true && typeof user.id==='string' && user.id.length>0,'Workspace membership required.',403)
    const body=await request.text()
    demand(body.length<8192,'Update too large.',413)
    let data
    try{data=JSON.parse(body)}catch{}
    demand(data&&typeof data==='object','Invalid message.')
    if(url.pathname==='/api/studio')return json(await collaborate(db,user,data))
    // Invite links and the same code box work for both kinds of room.
    if(url.pathname==='/api/resort'||url.pathname==='/api/room'&&data.op==='join'&&await isResort(db,data.code))
      return json(await manageResort(db,user,data))
    demand(url.pathname==='/api/room','Unknown endpoint.',404)
    return json(await manageRoom(db,user,data))
  }catch(e){
    if(e instanceof ApiProblem)return json({error:e.message,tag:e.tag},e.status)
    return json({error:'Workspace unavailable. Please try again.'},503)
  }
}

export default {
  async fetch(request,env){
    if(!env.IDENTITY)return json({error:'Private workspace required.'},403)
    const identify=async req=>{
      const result=await env.IDENTITY.fetch('https://identity.internal/member',{
        headers:{cookie:req.headers.get('cookie')||''}
      })
      return result.ok?result.json():null
    }
    if(new URL(request.url).pathname.startsWith('/api/'))return api(request,env.DB,identify)
    const user=await identify(request)
    if(!user?.member||!user.id)return json({error:'Private workspace required.'},403)
    return env.ASSETS.fetch(request)
  }
}
