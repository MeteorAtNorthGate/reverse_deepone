import assert from 'node:assert/strict'
import {test} from 'node:test'
import {existsSync,readFileSync} from 'node:fs'
import {initial,units} from '../web/game.mjs'
import {birthday,conversation,playlist,voiceList} from '../web/home-voice.mjs'

const seq=['a','b'].map(id=>({id,clip:id+'.mp3',ms:4500,zh:'短句'}))
function session(t){
 t.mock.timers.enable({apis:['setTimeout']})
 const shown=[],cleared=[],music=[],recordings=[]
 const settings=initial().settings
 settings.sound=true
 const player=conversation({
  settings:()=>settings,
  display:(line,kind,i,total)=>shown.push([line.id,kind,i,total]),
  clear:kind=>cleared.push(kind), duck:active=>music.push(active),
  createAudio(){
   const clip={play(){this.onplaying();return new Promise((_,reject)=>this.fail=reject)},
    pause(){this.paused=true},removeAttribute(){},load(){}}
   recordings.push(clip)
   return clip
  }
 })
 return {player,settings,shown,cleared,music,recordings,tick:n=>t.mock.timers.tick(n)}
}

test('one speaker per turn, volume and music recover after the last reply',t=>{
 const {player,shown,cleared,music,recordings,tick}=session(t)
 player.play(seq)
 assert.equal(recordings[0].volume,.85)
 assert.equal(recordings[0].src,'/voices/a.mp3')
 tick(3600)
 assert.equal(recordings.length,1)
 recordings[0].onended()
 assert.equal(recordings[0].paused,true)
 assert.deepEqual(music,[true])
 tick(210)
 assert.deepEqual(shown,[['a','home',0,2],['b','home',1,2]])
 recordings[1].onended()
 tick(500)
 assert.deepEqual(music,[true,false])
 assert.deepEqual(cleared,['home'])
 assert.equal(player.active,false)
})

test('late errors and ended events from replaced audio cannot change the new bubble',async t=>{
 const {player,shown,cleared,music,recordings,tick}=session(t)
 player.play(seq)
 const old=recordings[0], ended=old.onended, errored=old.onerror
 player.play([seq[1]])
 old.fail(Error('aborted'))
 await Promise.resolve()
 ended()
 errored()
 tick(3400)
 assert.equal(old.paused,true)
 assert.equal(recordings.length,2)
 assert.equal(shown.length,2)
 assert.equal(recordings[1].paused,undefined)
 assert.equal(music.at(-1),true)
 player.stop()
 tick(10000)
 assert.deepEqual(cleared,['home'])
 assert.equal(recordings[1].paused,true)
})

test('muted or zero volume stays text-only and unmute replays just the current turn',t=>{
 const {settings,player,shown,recordings,tick}=session(t)
 settings.sound=false
 player.play(seq)
 tick(3000)
 assert.equal(shown.at(-1)[0],'b')
 settings.sound=true
 settings.voice=0
 player.replay()
 assert.equal(recordings.length,0)
 settings.voice=23
 player.replay()
 assert.equal(recordings[0].volume,.23)
 assert.equal(recordings[0].src,'/voices/b.mp3')
 settings.sound=false
 player.replay()
 assert.equal(recordings[0].paused,true)
 tick(3000)
 assert.equal(player.active,false)
})

test('errors, missing files and stalled decoders leave readable text, then reset',async t=>{
 const {player,recordings,cleared,shown,tick}=session(t)
 player.play(seq)
 recordings[0].fail(Error('unavailable'))
 await Promise.resolve()
 tick(3000)
 assert.equal(shown.at(-1)[0],'b')
 recordings[1].onerror()
 tick(3000)
 assert.equal(player.active,false)
 player.play([{zh:'仅字幕'}])
 tick(3000)
 assert.equal(recordings.length,2)
 player.play([seq[0]],'gift')
 tick(8500)
 tick(3000)
 assert.deepEqual(cleared,['home','home','gift'])
 assert.equal(recordings[2].paused,true)
})

test('cancelling in the gap between speakers suppresses the guest',t=>{
 const {player,recordings,tick,music}=session(t)
 player.play(seq)
 recordings[0].onended()
 player.stop()
 tick(8000)
 assert.deepEqual(music,[true,false])
 assert.equal(recordings.length,1)
 assert.equal(player.active,false)
})

test('silencing a pending second speaker restores the music immediately',t=>{
 const {player,settings,recordings,tick,music}=session(t)
 player.play(seq)
 recordings[0].onended()
 settings.sound=false
 tick(210)
 assert.deepEqual(music,[true,false])
 assert.equal(recordings.length,1)
})

test('home subtitles and birthday text are escaped, missing pack is optional',()=>{
 const s=initial(),ctx={s}
 assert.equal(playlist(ctx),undefined)
 assert.equal(birthday(ctx),'')
 const row={ja:'<aside>',zh:'<p>&',unit:'1001'}
 ctx.voices={home:{100102:[[row]]},birthday:{1001:row}}
 assert.match(voiceList(ctx),/&lt;aside&gt;/)
 assert.match(birthday(ctx),/&lt;p&gt;&amp;/)
 assert.doesNotMatch(birthday(ctx),/data-act="wish"/)
})

const index=new URL('../web/voices/index.json',import.meta.url)
test('the installed dialogue covers every partner and outfit and keeps the original turn order',
 {skip:!existsSync(index)},()=>{
 const voices=JSON.parse(readFileSync(index))
 const s=initial(),ctx={s,voices}
 const ids=new Set()
 assert.equal(Object.keys(voices.home).length,31)
 let total=0
 for(const unit of units){
  s.cover=unit.id
  assert.equal(voices.birthday[unit.id].id,'B'+unit.id)
  for(const art of unit.forms){
   s.skins[unit.id]=art
   const queue=playlist(ctx)
   assert.ok(queue.length>=3)
   total+=queue.length
   for(const turns of queue){
    assert.ok(turns.some(turn=>turn.unit===unit.id))
    for(const {id,clip} of turns){
     assert.ok(!ids.has(id))
     ids.add(id)
     if(clip)assert.ok(existsSync(new URL(clip,index)))
    }
   }
  }
 }
 assert.equal(total,288)
 assert.equal(ids.size,291)
 assert.deepEqual(voices.home['100102'].slice(3,6).map(q=>q.map(r=>r.unit)),[
  ['1001','1002'],['1002','1001'],['1001','1002']
 ])
 assert.ok(ids.has('C221-1')&&!ids.has('C230-1'))
})
