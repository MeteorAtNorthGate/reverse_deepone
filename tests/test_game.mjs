import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as g from '../web/game.mjs'
import {cuts} from '../web/player.mjs'
import {registerScenes,nextScene} from '../web/extras.mjs'
import {face,preview} from '../web/expressions.mjs'

test('face layers match portrait coordinates and can only show outfits of this character',()=>{
 const faces=Object.fromEntries(['100102','100103','100203'].map(art=>
  [art,[540,360,120,['smile','sad','anger','surprise','shy'],'/faces/'+art+'-01234567.png']]))
 const ctx={faces,cast:[{id:'1001',art:'100103',name:'A & B'}],ui:{castId:'1001'}}
 assert.equal(face('100103',{},'smile'),'')
 assert.match(face('100103',faces,'unique'),/data-mood="normal"/)
 const layer=face('100103',faces,'shy')
 assert.match(layer,/left:45\.00000%;top:30\.00000%;width:10\.00000%/)
 assert.match(layer,/background-position:100% 0/)
 assert.match(preview(ctx),/A &amp; B/)
 assert.equal(preview(ctx).match(/<figure>/g).length,6)
 assert.doesNotMatch(preview(ctx),/100203/)
 ctx.ui.faceArt='100102'
 assert.match(preview(ctx),/\/faces\/100102-/)
 ctx.ui.faceArt='100203'
 assert.match(preview(ctx),/\/faces\/100103-/)
})

test('old saves migrate and independent bookmarks survive a missing companion pack',()=>{
 const s=g.initial(),ids=new Set(['main'])
 delete s.scenes
 delete s.settings.voice
 delete s.settings.upscale
 delete s.settings.expressions
 g.validate(s,ids,170)
 assert.equal(s.settings.voice,85)
 assert.equal(s.settings.upscale,false)
 assert.equal(s.settings.expressions,true)
 s.settings.expressions=false
 assert.equal(g.validate(structuredClone(s),ids,170).settings.expressions,false)
 assert.throws(()=>g.validate({...s,settings:{...s.settings,expressions:1}},ids,170))
 s.settings.upscale=true
 assert.equal(g.validate(structuredClone(s),ids,170).settings.upscale,true)
 assert.throws(()=>g.validate({...s,settings:{...s.settings,upscale:'yes'}},ids,170))
 assert.deepEqual(s.scenes,{resume:null,read:[],favorites:[]})
 const id='scene/ja20251102/character/1001/adultr/10010705'
 s.scenes.resume={id,stage:null,at:35,answers:[1]}
 s.scenes.read.push('scene/zh/character/1001/adultr/10010705_old')
 s.scenes.favorites.push('scene/zh/room/adultw/50001')
 s.resume={id:'main',stage:0,at:10,answers:[]}
 assert.deepEqual(g.validate(structuredClone(s),ids,170),s)
 assert.throws(()=>g.validate({...s,scenes:{...s.scenes,read:['scene/../../.env']}},ids,170))
 assert.throws(()=>g.validate({...s,scenes:{...s.scenes,resume:{...s.scenes.resume,stage:1}}},ids,170))
 assert.throws(()=>g.validate({...s,read:[id]},new Set(['main',id]),170))
 assert.throws(()=>g.validate({...s,settings:{...s.settings,voice:101}},ids,170))
})

test('scene versions group by complete script identity and cuts retain repeated images',()=>{
 const ctx={s:g.initial(),cast:[],ui:{},cards:new Map()}
 const cards=['1','1_old','2','1'].map((number,i)=>{
   const lang=i===3?'ja20251102':'zh'
   return {id:'scene/'+lang+'/cabin/adultr/'+number,category:'cabin',group:'',kind:'adultr',names:[],number,lang}
 })
 registerScenes(ctx,{cards,stats:{}})
 assert.deepEqual(cards[0].variants,[cards[0].id,cards[1].id,cards[3].id])
 assert.equal(nextScene(ctx,cards[0]),cards[2].id)
 assert.equal(nextScene(ctx,cards[1]),null)
 const a={still:'a',clips:[]},b={still:'a',clips:['movie1','movie2']}
 assert.deepEqual(cuts([{},a,a,b,b,{},a]),[1,3,6])
})

test('validation accepts archive bookmarks from locked stages but never unlocks combat',()=>{
 const s=g.initial(), ids=new Set(['id'])
 s.resume={id:'id',stage:9,answers:[1],at:44}
 assert.equal(g.validate(s,ids,170),s)
 assert.throws(()=>g.createBattle(s,9))
 for(const patch of [{gold:-10},{stars:[0]},{team:['1001','1001','1001']},{skins:{1001:'100205'}},
   {resume:{...s.resume,stage:170}},{resume:{...s.resume,id:'missing'}},{settings:{...s.settings,speed:-1}}]){
  assert.throws(()=>g.validate({...s,...patch},ids,170))
 }
})

test('claiming and paying out can each happen once',()=>{
 const s=g.initial()
 assert.equal(g.claim(s,'first'),false)
 assert.ok(g.claim(s,'gift'))
 assert.equal(g.claim(s,'gift'),false)
 const fight=()=>{
  const b=g.createBattle(s,0)
  while(!b.outcome)assert.ok(g.act(b,g.autoCommand(b)))
  return b
 }
 const b=fight()
 const r=g.victory(s,b)
 assert.equal(r.stars,3)
 assert.ok(r.first)
 assert.equal(g.victory(s,b),null)
 assert.equal(g.act(b,'attack'),false)
 assert.ok(g.claim(s,'first'))
 const repeat=g.victory(s,fight())
 assert.equal(repeat.first,false)
 assert.equal(repeat.crystals,0)
 assert.ok(repeat.gold<r.gold)
 assert.deepEqual(s.stars,[3])
})

test('dupes convert to coins, exclusivity is maintained and currency never goes negative',()=>{
 const s=g.initial()
 assert.equal(g.summon(s,10).length,0)
 assert.equal(g.summon(s,1,()=>0)[0].fresh,true)
 const gold=s.gold
 assert.equal(g.summon(s,1,()=>0)[0].fresh,false)
 assert.equal(s.gold,gold+300)
 assert.ok(g.assign(s,0,'1003'))
 assert.deepEqual(s.team,['1003','1002','1001'])
 assert.equal(g.assign(s,0,'1015'),false)
 while(g.level(s,'1001')){}
 assert.ok(s.gold>=0)
 assert.ok(s.owned['1001']>1)
 assert.equal(g.level(s,'1015'),false)
})

test('guard, cooldown, weakness, healing, loss and retry',()=>{
 const s=g.initial(), b=g.createBattle(s,0)
 assert.ok(b.allies[0].hit>b.allies[0].atk)
 assert.ok(!g.act(b,'0'))
 const normal=g.intent(b).damage
 assert.ok(g.act(b,'guard'))
 assert.ok(b.last.received<normal)
 b.hp=200
 g.act(b,'2')
 assert.ok(b.last.heal>0)
 assert.equal(b.cool[2],2)
 assert.ok(!g.canUse(b,2))
 s.stars=Array(169).fill(1)
 const hardest=g.createBattle(s,169)
 while(!hardest.outcome)g.act(hardest,'attack')
 assert.equal(hardest.outcome,'loss')
 assert.equal(g.victory(s,hardest),null)
 const retry=g.createBattle(s,169)
 assert.equal(retry.hp,retry.max)
 assert.equal(retry.turn,1)
})

test('all 170 encounters can be cleared in order without extra rewards or grinding',()=>{
 const s=g.initial()
 for(let n=0;n<170;n++){
  for(const id of s.team){
   while(s.owned[id]<g.stage(n).level)assert.ok(g.level(s,id))
  }
  const b=g.createBattle(s,n)
  while(!b.outcome)assert.ok(g.act(b,g.autoCommand(b)))
  assert.equal(b.outcome,'win','stage '+g.designation(n))
  assert.ok(g.victory(s,b).first)
 }
 assert.equal(s.stars.length,170)
 assert.equal(s.draws,0)
 assert.equal(s.victories,170)
 assert.ok(g.claim(s,'all'))
})
