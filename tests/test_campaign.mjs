import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial,validate,chapters} from '../web/game.mjs'
import {basePitch,battleSong,canEnter,locations,sceneNumber,setChapter,tune} from '../web/campaign.mjs'
import {fractureMesh} from '../web/encounter.mjs'

const route=Array.from({length:170},(_,n)=>'quest/'+(10001+Math.floor(n/10)+(n>=90?1:0))+'/'+n)

test('chapter art follows ordered episodes in the map, archive reader and battle',()=>{
 const ctx={ui:{},s:initial(),route,backdrops:new Set(locations.map(a=>a.id))}
 const root={dataset:{},style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}}}
 assert.equal(locations.length,chapters.length)
 assert.equal(ctx.backdrops.size,17)
 for(let n=0;n<170;n++){
  for(const page of ['story','quest','battle']){
   ctx.ui={page,n:page==='story'?169:n,reader:{id:route[n],stage:null}}
   assert.equal(sceneNumber(ctx.ui,route),n)
   setChapter(ctx,root)
   const id=String(Math.floor(n/10)+1).padStart(2,'0')
   assert.equal(root.dataset.chapter,id)
   assert.equal(root.style['--chapter-art'],'url("/chapters/'+id+'.png")')
   assert.equal(ctx.theme,page==='battle'?battleSong(n):locations[Math.floor(n/10)].music)
  }
 }
 for(const ui of [{page:'home'},{page:'story',reader:{id:'side/1'}},{page:'story',reader:{id:route[0],assets:[]}}]){
  ctx.ui=ui
  setChapter(ctx,root)
  assert.equal(root.dataset.chapter,undefined)
  assert.equal(root.style['--accent'],undefined)
  assert.equal(ctx.theme,'')
 }
})

test('only the matching unlocked quest can launch a battle',()=>{
 const s=initial()
 for(const stage of [null,undefined,-1,1,'0',.5,170])assert.equal(canEnter({stage,id:route[0]},s,route),false)
 assert.equal(canEnter({stage:0,id:route[1]},s,route),false)
 assert.equal(canEnter({stage:0,id:route[0]},s,route),true)
 s.stars=Array(170).fill(3)
 for(let i=0;i<170;i++)assert.equal(canEnter({stage:i,id:route[i]},s,route),true)
})

test('boss and regular tracks alternate and manual selections override either',()=>{
 assert.deepEqual([0,1,9,10,19,169].map(i=>battleSong(i)),['release','duel','clear','duel','overlap','clear'])
 for(let i=0;i<170;i++){
  assert.equal(battleSong(i,'invalid'),battleSong(i))
  assert.equal(battleSong(i,'overlap'),'overlap')
 }
})

test('old saves acquire the recorded pitch without replaying at double offset',()=>{
 const s=initial()
 delete s.settings.pitch
 delete s.settings.battleSong
 delete s.settings.reactions
 const media={}
 const prefs=validate(s,new Set(),170).settings
 assert.equal(prefs.reactions,true)
 assert.equal(prefs.battleSong,'auto')
 assert.equal(prefs.pitch,1.5)
 assert.equal(tune(media,prefs),1)
 assert.equal(media.preservesPitch,false)
 assert.equal(tune(media,prefs,0),2**(basePitch/12))
 for(let p=-2;p<=4;p+=.5){
  prefs.pitch=p
  validate(s,new Set(),170)
  assert.equal(tune(media,prefs),2**((p-basePitch)/12))
  assert.equal(media.defaultPlaybackRate,media.playbackRate)
 }
 for(const invalid of [{pitch:-2.5},{pitch:4.5},{pitch:1.25},{pitch:'1'},{battleSong:'toString'},{reactions:1}]){
  const bad=initial()
  Object.assign(bad.settings,invalid)
  assert.throws(()=>validate(bad,new Set(),170))
 }
})

test('shards exactly cover the scene before the break in all 170 encounters',()=>{
 for(let seed=42;seed<212;seed++){
  let area=0
  const mesh=fractureMesh(seed)
  for(const {points,vx,vy,delay} of mesh.pieces){
   assert.ok(Number.isFinite(vx+vy)&&delay>=0&&delay<.23)
   let twice=0
   points.forEach(([x,y],i)=>{
    assert.ok(x>=0&&x<=1440&&y>=0&&y<=810)
    const [u,v]=points[(i+1)%points.length]
    twice+=x*v-y*u
   })
   assert.ok(twice>0)
   area+=twice/2
  }
  assert.ok(Math.abs(area-1440*810)<1e-6)
 }
})
