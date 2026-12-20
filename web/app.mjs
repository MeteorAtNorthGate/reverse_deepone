import * as G from './game.mjs'
import * as views from './views.mjs'
import {gallery,listCast,castIndex,castDetail,perPage} from './gallery.mjs'
import {battle,dialog,story,replayButton,trackLabel} from './scenes.mjs'
import {esc,btn,square} from './ui.mjs'
import {request,writer,download,audioPlayer} from './client.mjs'
import * as annex from './extras.mjs'
import {mediaPlayer,cuts} from './player.mjs'
import {portraitRenderer} from './upscale.mjs'
import {homeVoice} from './home-voice.mjs'
import {battleSong,battleSongs,canEnter,setChapter,pitchLabel} from './campaign.mjs'
import {breakMirror} from './encounter.mjs'

const $=q=>document.querySelector(q)
const root=$('#game'), view=$('#view'), modal=$('#modal')
const ui={page:'home',panel:'',banner:0,slot:0,id:'1001',category:'quest',group:'',unread:false,
 search:'',p:0,n:0,reader:null,battle:null,fast:false,autoBattle:false,autoRead:false,hide:false}
const ctx={ui}
const player=mediaPlayer($('#storyMedia'),toast)
let loadingScenes,loadingFiles
let s,save,audio,chat,noticeTimer,turnTimer,readTimer,typeTimer,busy=false,typing=false
const portraits=portraitRenderer(root,ui,()=>{
 s.settings.upscale=false
 persist()
 if(ui.panel!=='settings')toast('Anime4K 暂不可用，已切回普通平滑缩放')
})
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
 ctx.faces=data.expressions||{}
 ctx.voices=data.voices
 ctx.backdrops=new Set(data.backdrops||[])
 ctx.scores=data.score||[]
 ctx.cast=castIndex(catalog,data.manifest.portraits)
 ctx.route=data.manifest.chapters.flat()
 ctx.cards=new Map(catalog.map(e=>{
   e.query=[e.id,e.title,...e.names,G.byId[e.group]?.name||''].join(' ').toLowerCase()
   return [e.id,e]
 }))
 s=ctx.s=data.state?G.validate(data.state,ctx.cards,ctx.route.length):G.initial()
 save=writer(data.revision,savedError)
 audio=audioPlayer(data.manifest.music,ctx.scores,ctx.voices?.pitch??0)
 chat=homeVoice(ctx,audio)
 ui.n=latest()
 ui.id=s.cover
 draw()
 if(s.settings.upscale)portraits.setEnabled(true)
}
function latest(){return Math.min(ctx.route.length-1,s.stars.length)}
function draw(){
 chat.stop()
 clearTimeout(turnTimer)
 clearTimeout(readTimer)
 clearInterval(typeTimer)
 typing=false
 root.classList.toggle('reduced',!s.settings.motion)
 root.dataset.screen=ui.page
 root.dataset.dialog=ui.panel
 setChapter(ctx,root)
 audio.score(s.settings,ctx.theme)
 if(ui.page==='story'){
   view.innerHTML=story(ctx)
   player.sync(ui.reader,s.settings)
   typeLine()
 }else if(ui.page==='battle'){
   view.innerHTML=battle(ctx)
   scheduleTurn()
 }else{
   const render={gallery,extras:annex.extras,files:annex.files}[ui.page]||views[ui.page]
   view.innerHTML=render(ctx)+views.chrome(ctx)
 }
 renderPanel()
}
function renderPanel(){
 root.dataset.dialog=ui.panel
 root.classList.toggle('noExpressions',!s.settings.expressions)
 modal.innerHTML=ui.panel==='asset'?annex.fileViewer(ctx):ui.panel?dialog(ctx,ui.panel):''
 player.block(!!ui.panel)
 audio.block(s.settings,ui.panel==='asset')
 const media=modal.querySelector('audio,video')
 if(media){
  media.volume=s.settings.voice/100
  media.onerror=()=>toast('无法读取此文件，请检查素材包或媒体格式')
 }
 view.inert=!!ui.panel||!!ui.entering
 portraits.refresh()
 const log=$('.log')
 if(log)log.scrollTop=log.scrollHeight
}
function show(type){
 chat.stop()
 if(ui.panel==='mixer')stopSamples()
 if(type==='mixer')audio.speak(s.settings,'')
 ui.panel=type
 clearTimeout(turnTimer)
 clearTimeout(readTimer)
 if(ui.reader) finishTyping()
 renderPanel()
}
function stopSamples(){
 ui.listening=''
 audio.speak(s.settings,'')
 audio.score(s.settings,ctx.theme)
}
function close(){
 chat.stop()
 if(ui.panel==='mixer')stopSamples()
 ui.panel=''
 ui.viewer=null
 renderPanel()
 scheduleTurn()
 scheduleRead()
}
function go(page){
 if(ui.page==='story'){audio.speak(s.settings,'');ui.reader=null;player.sync(null,s.settings)}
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
 portraits.refresh()
}
function updateList(){
 const results=$('#results')
 if(results) results.innerHTML=views.archiveList(ctx)
}
async function loadScenes(character){
 ui.loadError=''
 go('extras')
 try{
  if(!ctx.scenes){
   loadingScenes??=request('/api/scenes').then(data=>annex.registerScenes(ctx,data))
   await loadingScenes
  }
  if(character)Object.assign(ui.extras,{category:'character',p:0,search:character,lang:'all',filter:'all',unread:false,source:null})
 }catch(e){ui.loadError=e.message;loadingScenes=null}
 if(ui.page==='extras')draw()
}
async function loadFiles(){
 go('files')
 try{
  if(!ctx.assets){
   loadingFiles??=request('/api/assets').then(data=>annex.registerAssets(ctx,data))
   await loadingFiles
  }
  if(ui.page==='files')draw()
 }catch(e){loadingFiles=null;if(ui.page==='files')go('extras');throw e}
}
function updateAnnex(reset=true){
 if(reset)ui[ui.page].p=0
 $('#annexRows').innerHTML=(ui.page==='files'?annex.fileRows:annex.sceneRows)(ctx)
}
function fileView(list,index){
 if(!list[index])return
 ui.viewer={list,index}
 show('asset')
}
async function locateFile(){
 const current=ui.viewer
 const {path}=current.list[current.index]
 const related=await request('/api/related?'+new URLSearchParams({path}))
 if(ui.viewer!==current||ui.panel!=='asset')return
 if(!related.length)return toast('没有直接引用本文件的回想篇目')
 Object.assign(ui.extras,{category:'all',search:'',lang:'all',filter:'all',unread:false,p:0,
   source:{path,ids:new Set(related)}})
 close()
 go('extras')
}
function refreshSound(){
 if(ui.page==='story'){
  const button=$('.reader [data-act="sound"]')
  const on=s.settings.sound
  if(button)button.outerHTML=square('sound',on?'sound':'mute',on?'静音':'开启声音')
  $('.readBottom [data-act="replayVoice"]')?.remove()
  $('.readBottom small')?.insertAdjacentHTML('afterend',replayButton(ctx))
 }else if(ui.page==='battle'){
  const label=$('.battleTrack')
  if(label)label.outerHTML=trackLabel(ctx)
 }else{
  const holder=document.createElement('div')
  holder.innerHTML=views.chrome(ctx)
  $('header button[data-act="sound"]')?.replaceWith(holder.querySelector('[data-act="sound"]'))
 }
 player.volumeFor(s.settings)
}
const progress=id=>id.startsWith('scene/')?s.scenes:s
function toggleFavorite(id){
 const {favorites}=progress(id)
 const at=favorites.indexOf(id)
 if(at<0) favorites.push(id)
 else favorites.splice(at,1)
 persist()
 if(ui.page==='story')$('.i-heart')?.closest('button').classList.toggle('lit',at<0)
 else draw()
 toast(at<0?'已加入收藏':'已取消收藏')
}

// The bookmark stores only a script key, explicit choices and a line number.
async function read(id,stage=null,answers=[],at=0,origin=null,locate=null,resuming=false){
 if(busy||!ctx.cards.has(id))return
 chat.stop()
 busy=true
 try{
  const data=await request('/api/story?'+new URLSearchParams({id,answers:answers.join(',')}))
  if(!data.frames.length) throw Error('本篇没有可显示的台词')
  if(locate){
   const line=annex.position(data,locate)
   if(line>=0){at=line;locate=null}
   else if(!data.waiting)locate=null
  }
  ui.reader={id,stage,origin:origin||(data.assets?'extras':stage===null?'archive':'quest'),...data,
    cuts:data.assets?cuts(data.frames):[],locate,
    shots:resuming?[]:data.frames[at]?.before?.slice()||[],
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
 progress(id).resume={id,stage,at,answers}
 persist()
}
function finishTyping(){
 clearInterval(typeTimer)
 typing=false
 const r=ui.reader
 if(!r||r.shots.length||!$('#words'))return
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
 if(r.shots.length){
   audio.speak(s.settings,'')
   scheduleRead()
   return
 }
 audio.speak(s.settings,row.voice,!!r.assets,row.reaction)
 if(!row.text||row.options||s.settings.speed===0||ui.hide){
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
 if(ui.page==='story'&&!ui.panel&&!ui.hide&&!typing){
   const r=ui.reader,row=r.frames[r.at]
   if(r.shots.length){
     readTimer=setTimeout(advance,r.shots[0].hold)
     return
   }
   if(row.options)return
   const hold=!r.manual&&row.hold&&r.at<r.frames.length-1?Math.max(250,row.hold):0
   if(!ui.autoRead&&!hold)return
   const ready=()=>{
    if(audio.speaking())readTimer=setTimeout(ready,140)
    else advance()
   }
   readTimer=setTimeout(ready,hold||s.settings.delay)
 }
}
function advance(){
 if(ui.page!=='story'||ui.panel||busy||ui.entering)return
 const r=ui.reader
 if(ui.hide){ui.hide=false;$('.reader').classList.remove('conceal');scheduleRead();return}
 if(typing){finishTyping();return}
 if(r.shots.length){r.shots.shift();draw();return}
 if(r.frames[r.at].options)return
 if(r.at+1===r.frames.length){finishStory(true);return}
 r.at++
 r.shots=r.frames[r.at].before?.slice()||[]
 r.manual=false
 bookmark()
 draw()
}
function finishStory(done,skipToBattle=false){
 const r=ui.reader, e=ctx.cards.get(r.id)
 const state=progress(r.id)
 if(done&&!state.read.includes(r.id))state.read.push(r.id)
 ui.autoRead=false
 audio.speak(s.settings,'')
 if(state.resume?.id===r.id) state.resume=null
 if(r.assets)ui.nextId=annex.nextScene(ctx,e)
 else{
  const group=ctx.catalog.filter(a=>views.categoryOf(a)===views.categoryOf(e)&&
    (['quest','side'].includes(views.categoryOf(a))||a.group===e.group))
  ui.nextId=group[group.indexOf(e)+1]?.id
 }
 persist()
 if((done||skipToBattle)&&canEnter(r,s,ctx.route))return startFight()
 show('finished')
}
function jump(at){
 ui.reader.at=Math.min(ui.reader.frames.length-1,Math.max(at,0))
 ui.reader.shots=[]
 ui.reader.manual=true
 ui.panel=''
 ui.autoRead=false
 bookmark()
 draw()
}

async function startFight(){
 if(ui.entering)return
 const fromStory=ui.page==='story'
 if(fromStory&&!canEnter(ui.reader,s,ctx.route))return
 const n=fromStory?ui.reader.stage:ui.n
 const next=G.createBattle(s,n)
 const enter=()=>{
  ui.n=n
  ui.battle=next
  ui.prize=null
  if(ui.page==='battle')audio.score(s.settings,battleSong(n,s.settings.battleSong),true)
  go('battle')
 }
 if(!fromStory){enter();return}
 clearTimeout(readTimer)
 clearInterval(typeTimer)
 ui.entering=true
 ui.panel=''
 renderPanel()
 audio.fracture(s.settings)
 try{
  if(s.settings.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   await breakMirror(root,n,enter)
  }else enter()
 }finally{
  ui.entering=false
  view.inert=!!ui.panel
  scheduleTurn()
 }
}
function scheduleTurn(){
 clearTimeout(turnTimer)
 if(ui.page==='battle'&&!ui.entering&&!ui.panel&&ui.autoBattle&&!ui.battle.outcome){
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
function enableSound(){
 if(s.settings.sound)return
 s.settings.sound=true
 audio.update(s.settings)
 refreshSound()
 persist()
}

async function handle(action){
 if(!s||busy||ui.entering)return
 if(ui.battle?.outcome&&!ui.panel)return
 const [a,v]=action.split(':'), r=ui.reader
 if(!['act','talk','hear','say','wish','advance','testPitch','listenSong','skipFight'].includes(a))audio.cue(s.settings,a==='answer'?'choice':'click')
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
   if(!s.settings.sound&&ui.listening)stopSamples()
   audio.update(s.settings);persist()
   chat.replay()
   if(r&&s.settings.sound&&!r.shots.length&&ui.panel!=='mixer')audio.speak(s.settings,r.frames[r.at].voice,!!r.assets,r.frames[r.at].reaction)
   if(ui.panel)renderPanel()
   refreshSound()
   break
  case 'upscale':
   s.settings.upscale=!s.settings.upscale
   persist()
   return portraits.setEnabled(s.settings.upscale)
  case 'motion':s.settings.motion=!s.settings.motion;persist();root.classList.toggle('reduced',!s.settings.motion);renderPanel();break
  case 'expressions':s.settings.expressions=!s.settings.expressions;persist();renderPanel();break
  case 'showFaces':ui.faceArt='';show(a);break
  case 'faceArt':ui.faceArt=v;renderPanel();break
  case 'font':s.settings.scale=s.settings.scale===1?1.15:s.settings.scale===1.15?.9:1;persist();renderPanel()
   $('.textbox')?.style.setProperty('--scale',s.settings.scale)
   if($('#words'))fitText($('#words'))
   break
  case 'export':download(s);break
  case 'import':$('#file').click();break
  case 'replaceSave':{
   const previous=s.settings.upscale
   s=ctx.s=ui.importing;ui.n=latest();ui.id=s.cover;audio.update(s.settings)
   if(s.settings.upscale!==previous)portraits.setEnabled(s.settings.upscale)
   persist();go('home');toast('存档已恢复');break
  }
  case 'missions':case 'gift':case 'settings':case 'guide':case 'retreat':case 'skip':case 'history':show(a);break
  case 'mixer':case 'chapters':show(a);break
  case 'reactions':
   s.settings.reactions=!s.settings.reactions
   persist();renderPanel();refreshSound();break
  case 'battleSong':
   if(v!=='auto'&&!Object.hasOwn(battleSongs,v))return
   s.settings.battleSong=v
   if(ui.page==='battle')ctx.theme=battleSong(ui.n,v)
   stopSamples()
   persist();renderPanel();refreshSound();break
  case 'listenSong':
   if(!Object.hasOwn(battleSongs,v))return
   if(!s.settings.music)return toast('音乐音量为 0，请在设置中调高音乐音量')
   enableSound()
   if(ui.listening===v)stopSamples()
   else{
    ui.listening=v
    audio.speak(s.settings,'')
    audio.score(s.settings,v,true)
   }
   renderPanel();break
  case 'testPitch':
   if(!s.settings.voice)return toast('语音音量为 0，请在设置中调高语音音量')
   enableSound()
   stopSamples()
   audio.speak(s.settings,'',false,null,ctx.voices.birthday[s.cover])
   renderPanel();break
  case 'claim':
   if(G.claim(s,v)){persist();draw();toast('奖励已收下')}break
  case 'banner':ui.banner=+v;draw();break
  case 'partner':partner(+v);break
  case 'talk':chat.talk();break
  case 'voiceList':case 'voiceNotes':show(a);break
  case 'say':close();chat.talk(+v);break
  case 'hear':case 'wish':
   if(!s.settings.voice)return toast('语音音量为 0，请在设置中调高语音音量')
   enableSound()
   if(a==='wish')chat.wish()
   else chat.replay()
   break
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
  case 'selectChapter':{
   const first=+v*10
   if(!Number.isInteger(first)||first<0||first>=ctx.route.length)return
   ui.n=Math.floor(latest()/10)===+v?latest():first
   ui.panel='';draw();break
  }
  case 'latest':ui.n=latest();ui.panel='';draw();break
  case 'stage':ui.n=+v;draw();break
  case 'fight':return startFight()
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
  case 'extras':return loadScenes()
  case 'extrasCast':return loadScenes(ui.castId)
  case 'scope':ui.extras.category=v;ui.extras.p=0;ui.extras.source=null;draw();break
  case 'files':return loadFiles()
  case 'fileScope':ui.files.category=v;ui.files.p=0;draw();break
  case 'clearFiles':ui.files.search='';ui.files.p=0;draw();break
  case 'more':{
    const u=ui[ui.page]
    u.p=v==='first'?0:v==='last'?1e6:u.p+Number(v)
    updateAnnex(false);break
  }
  case 'fileView':fileView(ctx.matching,+v);break
  case 'locateFile':return locateFile()
  case 'fileLine':close();jump(+v);break
  case 'clearSource':ui.extras.source=null;ui.extras.p=0;draw();break
  case 'toggleOriginal':ui.viewer.original=!ui.viewer.original;renderPanel();break
  case 'fileStep':fileView(ui.viewer.list,ui.viewer.index+Number(v));break
  case 'sceneFiles':{
   const f=r.frames[r.at], ref=f.clips?.[0]||f.still||f.voice
   fileView(r.assets.map(path=>({path,issue:r.issues?.[path],recovered:r.recovered?.includes(path)})),Math.max(0,r.assets.indexOf(ref)));break
  }
  case 'cut':{
   const at=+v<0?r.cuts.findLast(i=>i<r.at):r.cuts.find(i=>i>r.at)
   if(at!==undefined)jump(at)
   break
  }
  case 'clipPause':player.toggle();break
  case 'clipRestart':player.restart();break
  case 'clipNext':player.next();break
  case 'replayVoice':
   enableSound()
   audio.speak(s.settings,r.frames[r.at].voice,!!r.assets,r.frames[r.at].reaction)
   scheduleRead();break
  case 'page':ui.p=v==='first'?0:v==='last'?1e6:ui.p+Number(v);updateList();break
  case 'fav':toggleFavorite(v);break
  case 'replayStory':ui.autoRead=false;return read(ctx.route[ui.n],null,[],0,'quest')
  case 'storyStage':
   ui.autoRead=false;return read(ctx.route[ui.n],ui.n)
  case 'read':ui.autoRead=false;return read(v)
  case 'scene':ui.autoRead=false;return read(v,null,[],0,'extras',ui.extras.source?.path)
  case 'variant':ui.autoRead=false;return read(v,null,r.answers,r.at,'extras')
  case 'resume':case 'resumeScene':{
   const {id,stage,answers,at}=a==='resume'?s.resume:s.scenes.resume
   ui.autoRead=false;return read(id,stage,answers,at,null,null,true)
  }
  case 'prev':jump(r.at-1);break
  case 'line':jump(+v);break
  case 'skipYes':return finishStory(false)
  case 'skipFight':return finishStory(false,true)
  case 'nextStory':return read(ui.nextId)
  case 'restart':return read(r.id,r.stage,[],0,r.origin)
  case 'advance':advance();break
  case 'answer':{
   const f=r.frames[r.at], answers=r.answers.slice(0,f.index)
   answers.push(+v)
   return read(r.id,r.stage,answers,r.at+1,r.origin,r.locate)
  }
  case 'autoRead':
   ui.autoRead=!ui.autoRead
   $('[data-act="autoRead"]').classList.toggle('active',ui.autoRead)
   scheduleRead();break
  case 'hide':ui.hide=true;finishTyping();$('.reader').classList.add('conceal');clearTimeout(readTimer);break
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
  t.nextElementSibling.textContent=t.dataset.option==='pitch'?pitchLabel(+t.value):t.value
  if(t.dataset.option==='pitch')audio.speak(s.settings,'')
  audio.update(s.settings);player.volumeFor(s.settings);persist()
 }else if(t.id==='sceneSearch'||t.id==='fileSearch'){
  ui[ui.page].search=t.value;updateAnnex()
 }else if(t.id==='castFilter'){
  ui.castFilter=t.value;ui.castPage=0;updateCast()
 }else if(t.id==='search'){
  ui.search=t.value;ui.p=0;updateList()
 }
})
document.addEventListener('change',async e=>{
 const t=e.target
 if(t.id==='sceneLang'||t.id==='sceneFormat'||t.id==='sceneUnread'){
  if(t.id==='sceneUnread')ui.extras.unread=t.checked
  else ui.extras[t.id==='sceneLang'?'lang':'filter']=t.value
  updateAnnex()
 }
 if(t.id==='jumpPage'&&t.value){ui[ui.page].p=Math.trunc(+t.value)-1;updateAnnex(false)}
 if(t.id==='cut')jump(+t.value)
 if(t.id==='edition')dispatch('variant:'+t.value)
 if(t.id==='filePick')fileView(ui.viewer.list,+t.value)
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
   else if(ui.page==='extras')dispatch('go:archive')
   else if(ui.page==='files')dispatch('go:extras')
   else dispatch('back')
   return
 }
 if(e.target.matches('input,select,textarea,video,audio'))return
 if(ui.panel==='asset'&&['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();dispatch(e.key==='ArrowLeft'?'fileStep:-1':'fileStep:1')
 }
 if(ui.panel)return
 if(ui.page==='story'){
  const key={' ':'advance',Enter:'advance',ArrowRight:'advance',ArrowLeft:'prev',h:ui.hide?'advance':'hide',a:'autoRead'}[e.key]
  if(key&&!(e.target.closest('button')&&['Enter',' '].includes(e.key))){
    e.preventDefault();dispatch(key)
  }
  if(/^[1-9]$/.test(e.key)) $(`[data-act="answer:${e.key}"]`)?.click()
 }
})
window.addEventListener('pagehide',()=>chat?.stop())
start().catch(e=>{
 console.error(e)
 view.innerHTML=`<div class="loading">加载失败　${esc(e.message)}<br>请检查本地服务及存档后刷新。</div>`
})
