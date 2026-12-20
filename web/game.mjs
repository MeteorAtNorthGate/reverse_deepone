// Pure offline rules. All numbers, rewards and chapter labels are local to this adaptation.
import {basePitch,battleSongs} from './campaign.mjs'
export const chapters = [
  '深海的访客','白色圣堂','梦中的姐妹','守护之人','原书的术式','失落的期待',
  '境门彼岸','命运的尽头','沉睡的棋子','结晶之心','善意的容器','维纳迪奥',
  '诞生的理由','理解之梦','生命的回声','无名的蜕变','醒来的世界'
]
export const openings = ['病室来客','空白的记忆','下一任家主','交锋','心之裂隙','光芒所至','抉择','偿还','阻拦者','不完美的侍从']
export const elements = ['火','水','风']
export const colors = ['#ff8562','#6be1ff','#81f6bf']
const unit = (id,name,english,art,element,skill,role,atk,hp,face,outfits=[]) =>
  ({id,name,english,art,element,skill,role,atk,hp,face,forms:[art,...outfits]})
export const units = [
  unit('1001','赤井亚纱花','ASAKA AKAI','100102',0,'绯焰之誓','强攻',42,165,[53,41],['100103','100104','100105','100106','100107']),
  unit('1002','布丽吉特','BRIDGET','100202',1,'苍蓝壁垒','守护',31,220,[50,37],['100203','100205']),
  unit('1003','卡蒂亚','KATIA','100302',2,'星光礼赞','治疗',30,182,[50,49],['100303','100305']),
  unit('1014','诺恩','NORN','101403',0,'绯月幻梦','破甲',41,184,[51,42],['101405']),
  unit('1007','吉泽尔','GISELLE','100702',2,'流星裁决','强攻',46,159,[49,43],['100703','100704','100707']),
  unit('1004','达娜','DANA','100402',2,'常青之诗','治疗',35,167,[49,36],['100403']),
  unit('1009','伊莉娜','IRINA','100902',1,'极夜之翼','破甲',39,197,[50,36]),
  unit('1029','罗泽特','ROSETTE','102903',0,'炽红之刃','守护',36,218,[49,45],['102904','102905']),
  unit('1042','想花','SOKA','104204',1,'寂静潮汐','强攻',47,166,[50,40],['104205','104206','104207']),
  unit('1012','莉迪亚','LYDIA','101202',1,'冰链结界','守护',37,231,[50,43]),
  unit('1013','米露瓦','MILVA','101302',2,'逐风之矢','破甲',43,174,[49,42]),
  unit('1015','弟橘旺华','OUKA','101502',0,'熔火奔袭','强攻',49,160,[50,37])
]
export const byId = Object.fromEntries(units.map(u=>[u.id,u]))
export const skills = {
  '强攻':'追加 330% 个人攻击伤害',
  '守护':'追加 150% 伤害，本轮减伤 80%',
  '治疗':'恢复 28% 小队生命，追加 80% 伤害',
  '破甲':'追加 140% 伤害，连续 3 回合增伤 45%'
}
export const foes = {
  ray:{name:'血潮魔鳐', art:'ray', type:'迅袭', pattern:[1,.8,1.45,.85]},
  wraith:{name:'沉默守卫',art:'wraith',type:'蓄力',pattern:[.8,.65,2.15,.8]},
  dragon:{name:'蚀月之龙',art:'dragon',type:'首领',pattern:[.9,1.7,1,2.15]}
}
export const initial = ()=>({
  version:1, name:'观测者', crystals:300, gold:1800, victories:0, draws:0,
  stars:[], owned:{1001:1,1002:1,1003:1,1014:1}, team:['1001','1002','1003'],
  cover:'1001', skins:{}, claimed:[], read:[], favorites:[], resume:null,
  scenes:{read:[],favorites:[],resume:null},
  settings:{sound:false,music:30,effects:40,voice:85,speed:32,delay:2400,motion:true,scale:1,upscale:false,expressions:true,
    pitch:basePitch,reactions:true,battleSong:'auto'}
})
const int = (n,min,max)=> Number.isInteger(n)&&n>=min&&n<=max
const validList = (xs,test)=> Array.isArray(xs)&&new Set(xs).size===xs.length&&xs.every(test)
const isUnit = id=>typeof id==='string' && Object.hasOwn(byId,id)
export function validate(s, ids, total) {
  const check = ok=>{if(!ok) throw Error('存档无效，未替换原进度。')}
  check(s?.version===1 && typeof s.name==='string' && s.name.trim() && s.name.length<=16)
  for(const k of ['crystals','gold','victories','draws']) check(int(s[k],0,1e9))
  check(s.owned && Object.entries(s.owned).every(([id,l])=>isUnit(id)&&int(l,1,60)))
  check(isUnit(s.cover)&&s.owned[s.cover]&&validList(s.team,id=>isUnit(id)&&s.owned[id])&&s.team.length===3)
  check(s.skins&&Object.entries(s.skins).every(([id,v])=>isUnit(id)&&byId[id].forms.includes(v)))
  check(Array.isArray(s.stars)&&s.stars.every(n=>int(n,1,3))&&s.stars.length<=total)
  check(validList(s.claimed,id=>id==='gift'||missions.some(m=>m.id===id)))
  const main=id=>typeof id==='string'&&!id.startsWith('scene/')&&ids.has(id)
  for(const key of ['read','favorites']) check(validList(s[key],main))
  const r=s.resume
  check(r===null||(r&&main(r.id)&&int(r.at,0,10000)&&Array.isArray(r.answers)&&r.answers.length<=128&&
    r.answers.every(a=>int(a,1,30))&&(r.stage===null||int(r.stage,0,total-1))))
  // Keep these bookmarks valid when moving a save between the portable and light builds.
  if(s.scenes===undefined)s.scenes={read:[],favorites:[],resume:null}
  const scene=id=>typeof id==='string'&&id.length<130&&/^scene\/(?:zh|ja\d+)\/(?:(?:character|other)\/\d+|cabin|room|tutorial|gacha)\/adult[rw]\/\d+(?:_old)?$/.test(id)
  check(s.scenes&&typeof s.scenes==='object'&&!Array.isArray(s.scenes))
  for(const key of ['read','favorites'])check(validList(s.scenes[key],scene))
  const mark=s.scenes.resume
  check(mark===null||(mark&&scene(mark.id)&&int(mark.at,0,10000)&&mark.stage===null&&
    Array.isArray(mark.answers)&&mark.answers.length<=128&&mark.answers.every(a=>int(a,1,30))))
  const o=s.settings
  if(o&&o.voice===undefined)o.voice=85
  if(o&&o.upscale===undefined)o.upscale=false
  check(o&&typeof o.upscale==='boolean')
  if(o.expressions===undefined)o.expressions=true
  check(typeof o.expressions==='boolean')
  if(o.pitch===undefined)o.pitch=basePitch
  if(o.reactions===undefined)o.reactions=true
  if(o.battleSong===undefined)o.battleSong='auto'
  check(typeof o.pitch==='number'&&int(o.pitch*2,-4,8)&&typeof o.reactions==='boolean')
  check(typeof o.battleSong==='string'&&(o.battleSong==='auto'||Object.hasOwn(battleSongs,o.battleSong)))
  check(o&&int(o.voice,0,100))
  check(o&&typeof o.sound==='boolean'&&typeof o.motion==='boolean'&&int(o.music,0,100)&&int(o.effects,0,100))
  check(int(o.speed,0,90)&&int(o.delay,800,7000)&&[.9,1,1.15].includes(o.scale))
  return s
}
export const pad=n=>String(n).padStart(2,'0')
export const designation=n=>pad(1+Math.floor(n/10))+'-'+pad(n%10+1)
export const rank=s=>1+Math.floor(s.victories/3)
export const artOf=(s,id)=>s.skins[id]||byId[id].art
export const levelFee=level=>100+level*12
export function level(s,id){
  const lv=s.owned[id]
  if(!lv || lv>=60 || s.gold<levelFee(lv)) return false
  s.gold-=levelFee(lv)
  s.owned[id]++
  return true
}
export function stats(s,id) {
  const u=byId[id], lv=s.owned[id]||1
  const atk=Math.round(u.atk*(1+(lv-1)*.09)), hp=Math.round(u.hp*(1+(lv-1)*.075))
  return {atk,hp,lv,power:atk*5+hp}
}
export const power=s=>s.team.reduce((sum,id)=>sum+stats(s,id).power,0)
export function assign(s,slot,id) {
  if(!int(slot,0,2)||!s.owned[id]||!isUnit(id)) return false
  const other=s.team.indexOf(id)
  if(other>=0) s.team[other]=s.team[slot]
  s.team[slot]=id
  return true
}
export function summon(s,count,rng=Math.random) {
  if(![1,10].includes(count)||s.crystals<count*100) return []
  s.crystals-=count*100
  const out=[]
  for(let i=0;i<count;i++){
    const remaining=units.filter(u=>!s.owned[u.id])
    const pool=(s.draws%5===0 && remaining.length)?remaining:units
    const u=pool[Math.floor(rng()*pool.length)]
    const fresh=!s.owned[u.id]
    if(fresh) s.owned[u.id]=1
    else s.gold+=300
    s.draws++
    out.push({...u,fresh})
  }
  return out
}
export const missions=[
  {id:'first',name:'第一次出击',text:'通关任意 1 关',test:s=>s.stars.length>=1,gold:800,crystals:100},
  {id:'draw',name:'呼唤同伴',text:'进行 1 次召唤',test:s=>s.draws>0,gold:500,crystals:100},
  {id:'train',name:'并肩作战',text:'将 1 名角色升至 Lv. 3',test:s=>Object.values(s.owned).some(l=>l>=3),gold:600,crystals:100},
  {id:'book',name:'记忆的碎片',text:'读完任意 1 篇故事',test:s=>s.read.length>0,gold:1000,crystals:150},
  {id:'three',name:'星光所至',text:'三星通过 3 个关卡',test:s=>s.stars.filter(n=>n===3).length>=3,gold:1200,crystals:200},
  {id:'chapter',name:'深海的访客',text:'通关第 1 章',test:s=>s.stars.length>=10,gold:2000,crystals:500},
  {id:'all',name:'晨光彼岸',text:'通关全部 17 章',test:s=>s.stars.length>=170,gold:10000,crystals:3000}
]
export const gift={id:'gift',gold:2000,crystals:1000,test:()=>true}
export function claim(s,id) {
  const m=id==='gift'?gift:missions.find(m=>m.id===id)
  if(!m||!m.test(s)||s.claimed.includes(id)) return false
  s.gold+=m.gold
  s.crystals+=m.crystals
  s.claimed.push(id)
  return true
}
export function stage(n) {
  const chapter=Math.floor(n/10), step=n%10, boss=step===9
  const foe=boss?foes.dragon:((n+chapter)%2?foes.wraith:foes.ray)
  const hp=Math.round((345+Math.min(185,n*20))*(1+n*.024)*(boss?1.4:1))
  return {...foe,n,boss,chapter,step,hp,atk:Math.floor((61+Math.min(26,n*3))*(1+n*.018)),
    title:chapter===0?openings[step]:chapters[chapter]+' · '+pad(step+1),weak:(n+chapter)%3,
    gold:boss?1800:460+chapter*35,crystals:boss?200:50,
    level:1+Math.floor(n*.27),limit:boss?7:5}
}
export function createBattle(s,n) {
  if(!int(n,0,s.stars.length)) throw Error('尚未解锁该关卡')
  const foe=stage(n)
  const allies=s.team.map((id,i)=>{
    const u=byId[id], st=stats(s,id)
    return {...u,...st,art:artOf(s,id),hit:Math.round(st.atk*(u.element===foe.weak?1.35:1)*(i===0?1.15:1))}
  })
  const max=allies.reduce((p,a)=>p+a.hp,0)
  return {foe,allies,max,hp:max,enemy:foe.hp,turn:1,energy:1,cool:[0,0,0],exposed:0,outcome:'',last:null}
}
export function intent(b){
  const factor=b.foe.pattern[(b.turn-1)%b.foe.pattern.length]
  return {heavy:factor>=1.4,damage:Math.round(b.foe.atk*factor)}
}
export function canUse(b,i){return int(i,0,2)&&b.energy>=2&&b.cool[i]===0}
export function act(b,command){
  if(b.outcome) return false
  const index=Number(command), skill=command!=='attack'&&command!=='guard'
  if(skill&&!canUse(b,index)) return false
  const a=skill?b.allies[index]:null
  let damage=b.allies.reduce((p,a)=>p+a.hit,0), shield=1, heal=0
  if(a){
    b.energy-=2
    b.cool[index]=3
    if(a.role==='强攻') damage+=a.hit*3.3
    if(a.role==='守护'){damage+=a.hit*1.5;shield=.2}
    if(a.role==='治疗'){damage+=a.hit*.8;heal=Math.min(b.max-b.hp,Math.round(b.max*.28))}
    if(a.role==='破甲'){damage+=a.hit*1.4;b.exposed=3}
  }else{
    b.energy=Math.min(5,b.energy+1)
    if(command==='guard'){damage*=.58;shield=.22}
  }
  damage=Math.round(damage*(b.exposed>0?1.45:1))
  b.enemy=Math.max(0,b.enemy-damage)
  const received=b.enemy?Math.round(intent(b).damage*shield):0
  b.hp=Math.max(0,b.hp+heal-received)
  b.last={action:a?a.skill:(command==='guard'?'防御反击':'协同攻击'),command,damage,received,heal,turn:b.turn}
  b.cool=b.cool.map(n=>Math.max(0,n-1))
  b.exposed=Math.max(b.exposed-1,0)
  if(!b.enemy) b.outcome='win'
  else if(!b.hp||b.turn>=20) b.outcome='loss'
  else b.turn++
  return true
}
export function autoCommand(b){
  const hit=b.allies.reduce((p,a)=>p+a.hit,0)
  if(b.enemy<=hit*(b.exposed?1.45:1)) return 'attack'
  const get=role=>b.allies.findIndex((a,i)=>a.role===role&&canUse(b,i))
  const priorities=[b.hp<b.max*.45?'治疗':'',intent(b).heavy?'守护':'',
    !b.exposed&&b.enemy>hit*2.7?'破甲':'','强攻','破甲',b.hp<b.max*.75?'治疗':'']
  for(const type of priorities) if(get(type)!==-1) return String(get(type))
  return intent(b).heavy&&b.hp<=intent(b).damage*1.6?'guard':'attack'
}
export function victory(s,b){
  if(b.outcome!=='win'||b.paid||b.foe.n>s.stars.length) return null
  b.paid=true
  const f=b.foe, first=!s.stars[f.n]
  const stars=1+(b.turn<=f.limit)+(b.hp>=b.max*.5)
  s.stars[f.n]=Math.max(s.stars[f.n]||0,stars)
  const gold=first?f.gold:Math.round(f.gold*.35), crystals=first?f.crystals:0
  s.gold+=gold
  s.crystals+=crystals
  s.victories++
  return {gold,crystals,stars,first}
}
