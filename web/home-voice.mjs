import {artOf,byId,pad} from './game.mjs'
import {btn,esc,icon} from './ui.mjs'
import {face} from './expressions.mjs'
import {tune} from './campaign.mjs'

const fallback=['准备好了吗？这次也一起走吧。','听，鲸群正在经过穹顶。','今天的记录，就由我们一起写吧。']
 .map((zh,i)=>[{zh,mood:['smile','surprise','shy'][i]}])

export function playlist(ctx){
 const {s,voices}=ctx
 const queue=voices?.home?.[artOf(s,s.cover)]
 return Array.isArray(queue)&&queue.length?queue:undefined
}

// A new Audio per turn keeps a late error or ended event from advancing the next line.
export function conversation({settings,display,clear,duck,pitch,createAudio=()=>new Audio()}){
 let current,clip,timer,lowered=false
 function mix(active){
  if(lowered===active)return
  lowered=active
  duck(active)
 }
 function release(keepLow=false){
  clearTimeout(timer)
  if(clip){
   clip.onended=clip.onerror=clip.onplaying=null
   clip.pause()
   clip.removeAttribute('src')
   clip.load()
   clip=null
  }
  if(!keepLow)mix(false)
 }
 function stop(){
  if(!current)return
  const {kind}=current
  current=null
  release()
  clear(kind)
 }
 function play(lines,kind='home',at=0){
  release(true)
  const row=lines[at], prefs=settings()
  const token=current={lines,kind,at}
  display(row,kind,at,lines.length)
  function finish(){
   if(current!==token)return
   if(at+1<lines.length)play(lines,kind,at+1)
   else stop()
  }
  function silent(){
   release()
   timer=setTimeout(finish,Math.max(3000,row.zh.length*155))
  }
  if(!prefs.sound||!prefs.voice||!row.clip)return silent()
  const media=clip=createAudio()
  const active=()=>current===token&&clip===media
  const failed=()=>{if(active())silent()}
  media.onplaying=()=>{if(active())mix(true)}
  media.onended=()=>{
   if(!active())return
   // Keep the music down through the short pause between two speakers.
   release(at+1<lines.length)
   timer=setTimeout(finish,at+1<lines.length?210:500)
  }
  media.onerror=failed
  media.volume=prefs.voice/100
  // A stalled decoder cannot leave a bubble or the music volume stuck forever.
  media.src='/voices/'+row.clip
  const rate=tune(media,prefs,pitch)
  timer=setTimeout(failed,Math.round((row.ms||10000)/rate)+4000)
  media.play().catch(failed)
 }
 function replay(){
  if(current)play(current.lines,current.kind,current.at)
 }
 return {play,stop,replay,get active(){return !!current}}
}

export function homeVoice(ctx,audio){
 const $=selector=>document.querySelector(selector)
 const cursor=new Map()
 function expression(mood){
  const patch=$('.heroPlace .facePatch')
  if(patch)patch.outerHTML=face(artOf(ctx.s,ctx.s.cover),ctx.faces,mood)
 }
 const player=conversation({
  settings:()=>ctx.s.settings,
  pitch:ctx.voices?.pitch??0,
  duck:active=>audio.duck(ctx.s.settings,active),
  display(row,kind,at,total){
   if(kind==='gift'){
    const control=$('[data-act="wish"]')
    if(control)control.innerHTML=icon('pause',20)+' 停止播放'
    return
   }
   const bubble=$('.speech'), {s}=ctx
   const speaker=row.unit||s.cover
   const sound=s.settings.sound
   const replay=row.clip?btn('hear',icon(sound?'sound':'mute',18)+(sound?'重听':'开声重听'),'',
    sound?'重听这句':'打开声音并重听这句'):''
   bubble.innerHTML=`<small><b>${esc(byId[speaker].name)}${total>1?'　'+(at+1)+' / '+total:''}</b>${replay}</small>${esc(row.zh)}`
   bubble.hidden=false
   expression(speaker===s.cover?row.mood:'normal')
  },
  clear(kind){
   if(kind==='gift'){
    const control=$('[data-act="wish"]')
    if(control)control.innerHTML=icon('sound',20)+' 再听一次'
    return
   }
   const bubble=$('.speech')
   if(bubble)bubble.hidden=true
   expression('normal')
  }
 })
 function talk(index){
  const {s}=ctx, art=artOf(s,s.cover)
  const queue=playlist(ctx)||fallback
  const n=index??(cursor.get(art)||0)
  if(!queue[n])return
  cursor.set(art,(n+1)%queue.length)
  audio.update(s.settings)
  player.play(queue[n])
 }
 function wish(){
  if(player.active)return player.stop()
  const row=ctx.voices?.birthday?.[ctx.s.cover]
  if(row){
   audio.update(ctx.s.settings)
   player.play([row],'gift')
  }
 }
 return {talk,wish,replay:player.replay,stop:player.stop}
}

export function voiceList(ctx){
 const {s}=ctx, u=byId[s.cover], queue=playlist(ctx)
 const outfit=u.forms.indexOf(artOf(s,s.cover))+1
 const lines=queue.map((seq,i)=>btn('say:'+i,
  `<b>${pad(i+1)}</b><span>${seq.map(row=>`<span>${seq.length>1?'<em>'+esc(byId[row.unit].name)+'　</em>':''}${esc(row.zh)}<small lang="ja">${esc(row.ja)}</small></span>`).join('')}</span>${icon('play',20)}`)).join('')
 return `<div class="voiceHeading">衣装 ${pad(outfit)}　·　${queue.length} 段交谈
 ${btn('sound',icon(s.settings.sound?'sound':'mute',19)+(s.settings.sound?' 声音已开启':' 静音 · 点此开启'),'minor')}</div>
 <div class="voiceList">${lines}</div>
 <div class="voiceCredit">日语合成语音　·　Style-Bert-VITS2　/　JVNV F1、F2　/　Zonoko
 ${btn('voiceNotes','制作说明','link')}</div>`
}

export function voiceNotes(){
 return `<div class="voiceNotes"><p>这份生日礼物的交谈和祝福使用新写的日文台词，按伙伴和衣装选编，配有中文译文。声音由本地模型合成，未使用原声演员的录音训练。</p>
 <p>使用 Style-Bert-VITS2 日语模型，为每位伙伴分别调配音色、语速、音高和情绪。</p>
 <p><b>JVNV F1、F2</b>　litagin · CC BY-SA 4.0
 <small>https://huggingface.co/litagin/style_bert_vits2_jvnv</small></p>
 <p><b>Zonoko</b>　zgock · CC0 1.0
 <small>https://huggingface.co/zgock/style-bert-vits2-zonoko-cc0</small></p>
 <p><b>日语 DeBERTa</b>　京都大学 ku-nlp · CC BY-SA 4.0
 <small>https://huggingface.co/ku-nlp/deberta-v2-large-japanese-char-wwm</small></p>
 <p>以上音源的许可说明仅涉及合成配音。其他游戏素材另有各自的权利归属。
 <small>https://creativecommons.org/licenses/by-sa/4.0/</small></p></div>
 ${btn('voiceList','返回交谈','minor')}`
}

export function birthday(ctx){
 const {s}=ctx, line=ctx.voices?.birthday?.[s.cover]
 if(!line)return ''
 const label=s.settings.sound?'听祝福':'开声听祝福'
 return `<div class="birthdayVoice"><div><b>${esc(byId[s.cover].name)}</b>
 ${line.clip?btn('wish',icon('sound',20)+' '+label,'','播放伙伴的生日祝福，静音时会开启声音'):''}</div>
 <span>${esc(line.zh)}</span></div>`
}
