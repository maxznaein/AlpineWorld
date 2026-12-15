import {statement as sql,rows,demand,validSeq,str,token} from './common.js'
import {validCourse,validValue} from '../src/config.js'

export async function collaborate(db,user,p){
  demand(validCourse(p.course),'Unknown course.')
  const {course,field,revision,value}=p
  let update
  if(p.op==='field'){
    demand(typeof field==='string'&&validValue(field,value)&&validSeq(revision),'Invalid setting.')
    update=revision===0?sql(db,'INSERT OR IGNORE INTO studio_fields VALUES(?,?,?,1)',course,field,value):
      sql(db,'UPDATE studio_fields SET value=?,revision=revision+1 WHERE course=? AND field=? AND revision=?',value,course,field,revision)
  }else if(p.op==='add'){
    update=sql(db,'INSERT INTO studio_tasks(id,label) VALUES(?,?)',token(),str(p.label,100))
  }else if(p.op==='check'){
    demand(validSeq(revision)&&typeof p.done==='boolean','Invalid task.')
    update=sql(db,'UPDATE studio_tasks SET done=?,revision=revision+1 WHERE id=? AND revision=?',+p.done,str(p.id,12),revision)
  }else demand(p.op==='read','Unknown action.')
  if(update){
    const result=await update.run()
    demand(result.meta.changes===1,'Another editor changed this item. Refresh to compare.',409,'conflict')
  }
  return {fields:await rows(db,'SELECT field,value,revision FROM studio_fields WHERE course=?',course),
    tasks:await rows(db,'SELECT * FROM studio_tasks ORDER BY done,rowid DESC LIMIT 100')}
}
