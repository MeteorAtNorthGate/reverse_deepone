import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as g from '../web/game.mjs'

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
