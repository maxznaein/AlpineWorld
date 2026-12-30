// Every line of the game that is said out loud, as [who, words]: what art/voices.py records and tests/voices.test.js checks.
//   node tools/voice-lines.mjs   prints them with their file names
import {script} from '../src/saga.js'
import {script as winter,phoneAfter as winterCalls,finale,members,majority} from '../src/career.js'
import {voiceId} from '../src/audio.js'
import {checkIn,contacts} from '../src/phone.js'
import {phoneAfter,news} from '../src/saga.js'
import {coachLines} from '../src/lesson.js'
import {missions,hails,spoken} from '../src/open-missions.js'
const talk=book=>book.flatMap(i=>[i.brief,...Object.values(i.after||{}),...(i.options||[]).map(o=>o.reply),(i.along||[]).map(a=>a.slice(1,3))]).flatMap(l=>l||[]).filter(([who])=>who!=='note'&&who!=='text')
// The vote is read out with its count, however it goes.
const votes=Array.from({length:members+1},(_,votes)=>[-1,0,1].flatMap(bank=>finale({votes,against:members-votes,kept:votes>=majority,bank},0))).flat()
const calls=contacts.flatMap(({id})=>[0,1,2].flatMap(turn=>[{day:{snowing:true,air:-5}},{day:{snowing:false,air:5}}].flatMap(c=>['ride','lift','finish'].flatMap(s=>checkIn(id,turn,c,s))).map(text=>[id,text])))
const favours=Object.values(missions).flatMap(list=>list.flatMap((m,i)=>[[m.who,m.ask],[m.who,hails[i%3]],[m.who,spoken('',m.after)[1]],
  ...m.home?[m.home]:[],...m.clue?[]:[['the one who waits for '+m.name,m.thanks]],...(m.along||[]).map(a=>spoken(m.who,a[1]).slice(0,2))]))
export const lines=[...new Map([...talk(script),...talk(winter),...votes,...Object.values(phoneAfter),...Object.values(winterCalls),...calls,...Object.values(news).flatMap(part=>Object.entries(part).flatMap(([id,said])=>said.map(text=>[id,text]))),...script.filter(i=>i.lesson).flatMap(i=>coachLines(i).map(text=>[i.coach,text])),...favours]
  .map(([who,text])=>[voiceId(who,text),[who,text]])).entries()]
if(process.argv[1]?.endsWith('voice-lines.mjs'))console.log(JSON.stringify(lines))
