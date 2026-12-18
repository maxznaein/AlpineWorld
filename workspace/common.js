export class ApiProblem extends Error{
  constructor(status,message,tag='invalid'){
    super(message);this.status=status;this.tag=tag
  }
}
export function demand(condition,message,status=400,tag='invalid'){
  if(!condition)throw new ApiProblem(status,message,tag)
}
export const statement=(db,sql,...args)=>db.prepare(sql).bind(...args)
export const first=(db,sql,...args)=>statement(db,sql,...args).first()
export const rows=async(db,sql,...args)=>(await statement(db,sql,...args).all()).results
export function actor(request,agent=false){
  const id=request.headers.get('oai-authenticated-user-id')
  demand(id,'Sign in to the shared AlpineWorld site to use this feature.',401,'sign_in')
  const full=request.headers.get('oai-authenticated-user-full-name')||''
  let name=full
  if(request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){
    try{name=decodeURIComponent(full)}catch{name=''}
  }
  // Keep email addresses and platform identifiers out of the project UI.
  let label=name.trim().split(/\s+/)[0].slice(0,24)
  if(!label||label.includes('@'))label='Member'
  return {id,label:agent?'AI · '+label:label}
}
export const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
export function str(value,max=140,minimum=1){
  demand(typeof value==='string'&&value.trim().length>=minimum&&value.length<=max,'Enter between '+minimum+' and '+max+' characters.')
  return value.trim()
}
export function token(size=12){
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(size)),n=>chars[n%chars.length]).join('')
}
export function validSeq(n){return Number.isInteger(n)&&n>=0&&n<1e8}
