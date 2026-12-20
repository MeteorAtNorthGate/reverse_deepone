import * as G from './game.mjs'
import * as views from './views.mjs'
import {gallery,listCast,castIndex,castDetail,perPage} from './gallery.mjs'
import {battle,dialog,story} from './scenes.mjs'
import {esc,btn} from './ui.mjs'
import {request,writer,download,audioPlayer} from './client.mjs'

const $=q=>document.querySelector(q)
const root=$('#game'), view=$('#view'), modal=$('#modal')
const ui={page:'home',panel:'',banner:0,slot:0,id:'1001',category:'quest',group:'',unread:false,
 search:'',p:0,n:0,reader:null,battle:null,fast:false,autoBattle:false,autoRead:false,hide:false}
const ctx={ui}
let s,save,audio,noticeTimer,turnTimer,readTimer,typeTimer,speechTimer,busy=false,typing=false
function fit(){
 const scale=Math.min(innerWidth/1440,innerHeight/810)
 root.style.transform=`translate(-50%,-50%) scale(${scale})`
}
fit()
window.addEventListener('resize',fit)
function toast(text){
 clearTimeout(noticeTimer)
 $('#notice').textContent=text
 noticeTimer=setTimeout(()=>$('#notice').textContent='',2300)
}
function persist(){save(s)}
function savedError(error){
 $('#unsaved').innerHTML=error?`存档未写入　${esc(error)}　${btn('export','导出当前存档','link')}`:''
}

async function start(){
 const [data,catalog]=await Promise.all([request('/api/game'),request('/api/catalog')])
 ctx.catalog=catalog
 ctx.letter=data.letter
 ctx.cast=castIndex(catalog,data.manifest.portraits)
 ctx.route=data.manifest.chapters.flat()
 ctx.cards=new Map(catalog.map(e=>{
   e.query=[e.id,e.title,...e.names,G.byId[e.group]?.name||''].join(' ').toLowerCase()
   return [e.id,e]
 }))
 s=ctx.s=data.state?G.validate(data.state,ctx.cards,ctx.route.length):G.initial()
 save=writer(data.revision,savedError)
 audio=audioPlayer(data.manifest.music)
 ui.n=latest()
 ui.id=s.cover
 draw()
}
function latest(){return Math.min(ctx.route.length-1,s.stars.length)}
function draw(){
 clearTimeout(turnTimer)
 clearTimeout(readTimer)
 clearInterval(typeTimer)
 typing=false
 root.classList.toggle('reduced',!s.settings.motion)
 root.dataset.screen=ui.page
 root.dataset.dialog=ui.panel
 if(ui.page==='story'){
   view.innerHTML=story(ctx)
   typeLine()
 }else if(ui.page==='battle'){
   view.innerHTML=battle(ctx)
   scheduleTurn()
 }else{
   view.innerHTML=(ui.page==='gallery'?gallery:views[ui.page])(ctx)+views.chrome(ctx)
 }
 renderPanel()
}
function renderPanel(){
 root.dataset.dialog=ui.panel
 modal.innerHTML=ui.panel?dialog(ctx,ui.panel):''
 view.inert=!!ui.panel
 const log=$('.log')
 if(log)log.scrollTop=log.scrollHeight
}
function show(type){
 ui.panel=type
 clearTimeout(turnTimer)
 clearTimeout(readTimer)
 if(ui.reader) finishTyping()
 renderPanel()
}
function close(){
 ui.panel=''
 renderPanel()
 scheduleTurn()
 scheduleRead()
}
function go(page){
 if(ui.page==='story'){audio.speak(s.settings,'');ui.reader=null}
 if(ui.page==='battle'&&page!=='battle')ui.battle=null
 if(ui.page==='home'&&page==='quest')ui.n=latest()
 ui.page=page
 ui.panel=''
 ui.autoRead=false
 ui.hide=false
 draw()
}
function archive(cat,group='',search=''){
 Object.assign(ui,{category:cat,group,search,p:0,unread:false})
 go('archive')
}
function updateCast(){
 $('#castList').innerHTML=listCast(ctx)
 $('#castDetail').innerHTML=castDetail(ctx)
}
function updateList(){
 const results=$('#results')
 if(results) results.innerHTML=views.archiveList(ctx)
}
function toggleFavorite(id){
 const at=s.favorites.indexOf(id)
 if(at<0) s.favorites.push(id)
 else s.favorites.splice(at,1)
 persist()
 if(ui.page==='story')$('.i-heart')?.closest('button').classList.toggle('lit',at<0)
 else draw()
 toast(at<0?'已加入收藏':'已取消收藏')
}

// The bookmark stores only a script key, explicit choices and a line number.
async function read(id,stage=null,answers=[],at=0,origin=null){
 if(busy||!ctx.cards.has(id))return
 busy=true
 try{
  const data=await request('/api/story?'+new URLSearchParams({id,answers:answers.join(',')}))
  if(!data.frames.length) throw Error('本篇没有可显示的台词')
  ui.reader={id,stage,origin:origin||(stage===null?'archive':'quest'),...data,
    answers:answers.slice(0,data.answered),at:Math.min(at,data.frames.length-1)}
  if(stage!==null)ui.n=stage
  ui.page='story'
  ui.panel=''
  ui.hide=false
  ui.battle=null
  const endsOnChoice=!data.waiting&&at>=data.frames.length&&data.frames.at(-1).selected
  if(!endsOnChoice)bookmark()
  draw()
  if(endsOnChoice)finishStory(true)
 }finally{busy=false}
}
function bookmark(){
 const {id,stage,at,answers}=ui.reader
 s.resume={id,stage,at,answers}
 persist()
}
function finishTyping(){
 clearInterval(typeTimer)
 typing=false
 const r=ui.reader
 if(!r||!$('#words'))return
 const row=r.frames[r.at]
 const words=$('#words')
 words.textContent=row.options?r.frames[r.at-1]?.text||'请选择':row.text
 fitText(words)
 scheduleRead()
}
function fitText(words){
 words.style.fontSize=''
 let size=parseFloat(getComputedStyle(words).fontSize)
 while(words.scrollHeight>words.clientHeight+1&&size>18){
   words.style.fontSize=--size+'px'
 }
}
function typeLine(){
 const r=ui.reader, row=r.frames[r.at]
 audio.speak(s.settings,row.voice)
 if(row.options||s.settings.speed===0||ui.hide){
   finishTyping()
   return
 }
 typing=true
 const words=Array.from(row.text)
 let i=0
 typeTimer=setInterval(()=>{
  $('#words').textContent=words.slice(0,++i).join('')
  if(i>=words.length)finishTyping()
 },s.settings.speed)
}
function scheduleRead(){
 clearTimeout(readTimer)
 if(ui.page==='story'&&ui.autoRead&&!ui.panel&&!ui.hide&&!typing&&!ui.reader.frames[ui.reader.at].options){
   readTimer=setTimeout(advance,s.settings.delay)
 }
}
function advance(){
 if(ui.page!=='story'||ui.panel||busy)return
 const r=ui.reader
 if(ui.hide){ui.hide=false;$('.reader').classList.remove('conceal');scheduleRead();return}
 if(typing){finishTyping();return}
 if(r.frames[r.at].options)return
 if(r.at+1===r.frames.length){finishStory(true);return}
 r.at++
 bookmark()
 draw()
}
function finishStory(done){
 const r=ui.reader, e=ctx.cards.get(r.id)
 if(done&&!s.read.includes(r.id))s.read.push(r.id)
 ui.autoRead=false
 audio.speak(s.settings,'')
 if(s.resume?.id===r.id) s.resume=null
 const group=ctx.catalog.filter(a=>views.categoryOf(a)===views.categoryOf(e)&&
   (['quest','side'].includes(views.categoryOf(a))||a.group===e.group))
 ui.nextId=group[group.indexOf(e)+1]?.id
 persist()
 show('finished')
}
function jump(at){
 ui.reader.at=Math.max(at,0)
 ui.panel=''
 ui.autoRead=false
 bookmark()
 draw()
}

function startFight(){
 ui.battle=G.createBattle(s,ui.n)
 ui.prize=null
 go('battle')
}
function scheduleTurn(){
 clearTimeout(turnTimer)
 if(ui.page==='battle'&&!ui.panel&&ui.autoBattle&&!ui.battle.outcome){
  turnTimer=setTimeout(()=>attack(G.autoCommand(ui.battle)),ui.fast?430:980)
 }
}
function attack(command){
 const b=ui.battle
 if(!b||ui.panel||!G.act(b,command))return
 audio.cue(s.settings,b.outcome==='win'?'win':'hit')
 if(b.outcome==='win'){
   ui.prize=G.victory(s,b)
   persist()
 }
 draw()
 if(b.outcome){
   view.inert=true
   turnTimer=setTimeout(()=>show('result'),s.settings.motion?680:0)
 }
}
function partner(step){
 const list=G.units.filter(u=>s.owned[u.id])
 const i=list.findIndex(u=>u.id===s.cover)
 s.cover=list[(i+step+list.length)%list.length].id
 persist()
 draw()
}
function talk(){
 const lines=['准备好了吗？这次也一起走吧。','听，鲸群正在经过穹顶。','今天的记录，就由我们一起写吧。']
 const bubble=$('.speech')
 bubble.textContent=lines[(ui.chat||0)%lines.length]
 ui.chat=(ui.chat||0)+1
 bubble.hidden=false
 clearTimeout(speechTimer)
 speechTimer=setTimeout(()=>bubble.hidden=true,3000)
}

async function handle(action){
 if(!s||busy)return
 if(ui.battle?.outcome&&!ui.panel)return
 const [a,v]=action.split(':'), r=ui.reader
 if(a!=='act')audio.cue(s.settings,a==='answer'?'choice':'click')
 switch(a){
  case 'go':return go(v)
  case 'back':return go('home')
  case 'close':if(!['result','finished'].includes(ui.panel))close();break
  case 'full':
   if(document.fullscreenElement)await document.exitFullscreen()
   else await document.documentElement.requestFullscreen()
   break
  case 'sound':
   s.settings.sound=!s.settings.sound
   audio.update(s.settings);persist()
   if(ui.panel)renderPanel()
   if(ui.page!=='story'&&ui.page!=='battle'){
    const button=$('header button[data-act="sound"]')
    if(button){
     const holder=document.createElement('div')
     holder.innerHTML=views.chrome(ctx)
     button.replaceWith(holder.querySelector('[data-act="sound"]'))
    }
   }
   break
  case 'motion':s.settings.motion=!s.settings.motion;persist();root.classList.toggle('reduced',!s.settings.motion);renderPanel();break
  case 'font':s.settings.scale=s.settings.scale===1?1.15:s.settings.scale===1.15?.9:1;persist();renderPanel()
   $('.textbox')?.style.setProperty('--scale',s.settings.scale)
   if($('#words'))fitText($('#words'))
   break
  case 'export':download(s);break
  case 'import':$('#file').click();break
  case 'replaceSave':s=ctx.s=ui.importing;ui.n=latest();ui.id=s.cover;audio.update(s.settings);persist();go('home');toast('存档已恢复');break
  case 'missions':case 'gift':case 'settings':case 'guide':case 'retreat':case 'skip':case 'history':show(a);break
  case 'claim':
   if(G.claim(s,v)){persist();draw();toast('奖励已收下')}break
  case 'banner':ui.banner=+v;draw();break
  case 'partner':partner(+v);break
  case 'talk':talk();break
  case 'detail':ui.id=v;go('units');break
  case 'unit':ui.id=v;draw();break
  case 'outfit':ui.dress=v||s.cover;show('outfit');break
  case 'dress':
   if(G.byId[ui.dress].forms.includes(v)){
    s.skins[ui.dress]=v;persist();ui.panel='';draw();toast('已更换衣装')
   }break
  case 'cover':s.cover=ui.id;persist();draw();toast('已设为主页伙伴');break
  case 'train':if(G.level(s,ui.id)){persist();draw();toast('强化成功　Lv. '+s.owned[ui.id])}break
  case 'slot':ui.slot=+v;draw();break
  case 'assign':G.assign(s,ui.slot,v);persist();draw();break
  case 'optimize':
   s.team=Object.keys(s.owned).sort((a,b)=>G.stats(s,b).power-G.stats(s,a).power).slice(0,3)
   s.team.sort((a,b)=>G.stats(s,b).atk-G.stats(s,a).atk)
   persist();draw();toast('已选取战力最高的三位伙伴');break
  case 'draw':
   ui.drawn=G.summon(s,+v)
   if(ui.drawn.length){persist();ui.panel='draw';draw();audio.cue(s.settings,'win')}break
  case 'chapter':{
   const count=Math.ceil(ctx.route.length/10)
   ui.n=((Math.floor(ui.n/10)+Number(v)+count)%count)*10
   draw();break
  }
  case 'latest':ui.n=latest();draw();break
  case 'stage':ui.n=+v;draw();break
  case 'fight':startFight();break
  case 'act':attack(v);break
  case 'speed':ui.fast=!ui.fast;draw();break
  case 'autoBattle':ui.autoBattle=!ui.autoBattle;draw();break
  case 'nextStage':ui.n++;go('quest');break
  case 'quitFight':go('quest');break
  case 'related':
   if(ctx.catalog.some(e=>e.category==='character'&&e.group===v))archive('character',v)
   else archive('quest','',v==='1014'?'諾恩':G.byId[v].name)
   break
  case 'gallery':
   ui.castFilter=''
   ui.castId=v||'1001'
   ui.castPage=Math.max(0,Math.floor(ctx.cast.findIndex(r=>r.id===ui.castId)/perPage))
   go('gallery');break
  case 'portrait':ui.castId=v;updateCast();break
  case 'castPage':ui.castPage+=Number(v);updateCast();break
  case 'archive':archive(v);break
  case 'page':ui.p=v==='first'?0:v==='last'?1e6:ui.p+Number(v);updateList();break
  case 'fav':toggleFavorite(v);break
  case 'storyStage':case 'replayStory':
   ui.autoRead=false;return read(ctx.route[ui.n],ui.n)
  case 'read':ui.autoRead=false;return read(v)
  case 'resume':{
   const {id,stage,answers,at}=s.resume
   ui.autoRead=false;return read(id,stage,answers,at)
  }
  case 'prev':jump(r.at-1);break
  case 'line':jump(+v);break
  case 'skipYes':finishStory(false);break
  case 'nextStory':return read(ui.nextId)
  case 'restart':return read(r.id,r.stage)
  case 'advance':advance();break
  case 'answer':{
   const f=r.frames[r.at], answers=r.answers.slice(0,f.index)
   answers.push(+v)
   return read(r.id,r.stage,answers,r.at+1,r.origin)
  }
  case 'autoRead':
   ui.autoRead=!ui.autoRead
   $('[data-act="autoRead"]').classList.toggle('active',ui.autoRead)
   scheduleRead();break
  case 'hide':ui.hide=true;$('.reader').classList.add('conceal');clearTimeout(readTimer);break
  case 'exitStory':go(r.origin);break
 }
}

function dispatch(action){handle(action).catch(e=>{console.error(e);toast(e.message)})}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]')
 if(b&&!b.disabled) dispatch(b.dataset.act)
 else if(e.target.classList.contains('scrim'))dispatch('close')
})
document.addEventListener('input',e=>{
 const t=e.target
 if(t.dataset.option){
  s.settings[t.dataset.option]=+t.value
  t.nextElementSibling.textContent=t.value
  audio.update(s.settings);persist()
 }else if(t.id==='castFilter'){
  ui.castFilter=t.value;ui.castPage=0;updateCast()
 }else if(t.id==='search'){
  ui.search=t.value;ui.p=0;updateList()
 }
})
document.addEventListener('change',async e=>{
 const t=e.target
 if(t.id==='nickname'){s.name=t.value.trim()||s.name;t.value=s.name;persist()
   const user=$('.user strong');if(user)user.firstChild.textContent=s.name+' '
 }
 if(t.id==='unread'||t.id==='group'){
  if(t.id==='unread')ui.unread=t.checked
  else ui.group=t.value
  ui.p=0;updateList()
 }
 if(t.id==='file'&&t.files[0]){
  try{
   if(t.files[0].size>2e6)throw Error()
   ui.importing=G.validate(JSON.parse(await t.files[0].text()),ctx.cards,ctx.route.length)
   show('replace')
  }catch{toast('存档格式错误，未修改当前进度。');t.value=''}
 }
})
document.addEventListener('keydown',e=>{
 if(!s||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return
 if(e.key==='Escape'){
   if(ui.panel)dispatch('close')
   else if(ui.page==='battle')dispatch('retreat')
   else if(ui.page==='story')dispatch(ui.hide?'advance':'exitStory')
   else dispatch('back')
   return
 }
 if(ui.panel||e.target.matches('input,select,textarea'))return
 if(ui.page==='story'){
  const key={' ':'advance',Enter:'advance',ArrowRight:'advance',ArrowLeft:'prev',h:ui.hide?'advance':'hide',a:'autoRead'}[e.key]
  if(key&&!(e.target.closest('button')&&['Enter',' '].includes(e.key))){
    e.preventDefault();dispatch(key)
  }
  if(/^[1-9]$/.test(e.key)) $(`[data-act="answer:${e.key}"]`)?.click()
 }
})
start().catch(e=>{
 console.error(e)
 view.innerHTML=`<div class="loading">加载失败　${esc(e.message)}<br>请检查本地服务及存档后刷新。</div>`
})
