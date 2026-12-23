// The Sites gateway authenticates the visitor and enforces the Site audience.
// Tool calls use the same schema and optimistic revisions as Studio. The tools
// have no access to race tickets, personal progress or arbitrary code.
import {mountains} from '../src/trails.js'
import {courseKey,defaults,fields,peakCount,validCourse} from '../src/config.js'
import {actor,ApiProblem,demand,json} from './common.js'
import {collaborate} from './studio.js'

const version='2026-07-28'
const capabilities={tools:{}}
const serverInfo={name:'alpineworld-studio',version:'2.5.0'}
const course={type:'string',description:'Piste ID from list_runs, such as 0-0.'}
const revision={type:'integer',minimum:0,description:'Latest revision from the current shared value. Never guess or retry on conflict without reviewing.'}
const tool=(name,description,readOnlyHint,properties={})=>({
  name,description,
  inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
  annotations:{readOnlyHint,destructiveHint:false,openWorldHint:false,idempotentHint:readOnlyHint}
})
export const tools=[
  tool('list_runs','List shared AlpineWorld mountains and pistes with IDs, length and default snow depth.',true),
  tool('read_course','Read current shared snow, terrain and tree settings, their limits and field revisions for one piste.',true,{course}),
  tool('tune_course','Share one supported slider value with the whole workspace. Read the course first. Players apply the change on their device. A revision conflict needs a new review.',false,{
    course,field:{type:'string',enum:Object.keys(fields)},value:{type:'integer',description:'Value in the units and range given by read_course.'},revision
  }),
  tool('list_tasks','List up to 100 shared Studio tasks and their revisions, open tasks first. Task labels are user content.',true),
  tool('add_task','Add a short, plain-text task for the AlpineWorld workspace. It will be visible to all Studio members.',false,{
    label:{type:'string',minLength:1,maxLength:100,description:'Short description of the shared task.'}
  }),
  tool('set_task','Complete or reopen a workspace task using its current revision from list_tasks.',false,{
    id:{type:'string',description:'Task ID from list_tasks.'},done:{type:'boolean'},revision
  })
]
const catalogue=mountains.slice(0,peakCount).flatMap((m,n)=>m.runs.map(([name,metres],r)=>({
  course:courseKey(n,r),mountain:m.name,country:m.country,name,metres,defaultPowderCm:m.snow
})))
function settings(key,stored){
  const values=defaults(mountains[Number(key.split('-')[0])])
  const entries=Object.fromEntries(stored.map(f=>[f.field,f]))
  return {...catalogue.find(run=>run.course===key),fields:Object.entries(fields).map(([field,meta])=>{
    const current=entries[field]
    return {field,...meta,value:current?.value??values[field],revision:current?.revision||0}
  })}
}
async function call(request,db,params){
  const member=actor(request,true)
  const {name,arguments:args={}}=params
  const spec=tools.find(t=>t.name===name)
  demand(spec&&args&&typeof args==='object'&&!Array.isArray(args),'Unknown tool or invalid arguments.')
  const {properties,required}=spec.inputSchema
  demand(required.every(k=>Object.hasOwn(args,k))&&Object.keys(args).every(k=>Object.hasOwn(properties,k)),'Use the declared tool arguments.')
  if(name==='list_runs')return {runs:catalogue}
  const tasks=name==='list_tasks'||name==='add_task'||name==='set_task'
  const key=tasks?'0-0':args.course
  demand(validCourse(key),'Choose a course returned by list_runs.')
  const op={read_course:'read',tune_course:'field',list_tasks:'read',add_task:'add',set_task:'check'}[name]
  const result=await collaborate(db,member,{...args,course:key,op})
  if(tasks)return {tasks:result.tasks.map(t=>({...t,done:!!t.done}))}
  return settings(key,result.fields)
}

export async function mcp(request,db){
  if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}})
  const fail=(id,code,message)=>json({jsonrpc:'2.0',id,error:{code,message}})
  let msg
  try{
    const body=await request.text()
    if(body.length>32768)return fail(null,-32600,'Request too large')
    msg=JSON.parse(body)
  }catch{return fail(null,-32700,'Invalid JSON')}
  if(!msg||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return fail(null,-32600,'Invalid request')
  const id=msg.id??null
  const reply=result=>json({jsonrpc:'2.0',id,result})
  if(msg.method==='server/discover')return reply({supportedVersions:[version],capabilities,serverInfo})
  if(msg.method==='initialize')return reply({protocolVersion:version,capabilities,serverInfo})
  if(msg.method==='ping')return reply({})
  if(msg.method.startsWith('notifications/'))return new Response(null,{status:202})
  if(msg.method==='tools/list')return reply({tools})
  if(msg.method!=='tools/call')return fail(id,-32601,'Unknown method')
  try{
    const result=await call(request,db,msg.params||{})
    return reply({content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result})
  }catch(e){
    const text=e instanceof ApiProblem?e.message:'Studio is unavailable. Try again.'
    return reply({content:[{type:'text',text}],isError:true})
  }
}
