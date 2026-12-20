import {request} from './client.mjs'
import {esc} from './ui.mjs'

// Keep small tile icons light. The background, GUI and original media viewer
// never pass through the portrait renderer.
const targets='.hero, .actor, .sampleFace, .unitArt .sprite, .castArt .sprite, .spell .sprite, .ally, .cutin .sprite'
const normal='普通平滑缩放'
export function qualitySwitch(state={}){
 const {phase='off',cudnn,adapter}=state
 const on=phase==='on', pending=phase==='checking'
 const gpu=adapter?.replace(/^NVIDIA GeForce /,'')
 const hint=on?`${adapter||'GPU'} · Direct3D 11 着色器可独立运行，无需安装 cuDNN`:'应用于角色大图，保留原始文件'
 const detail=pending?'正在检测 cuDNN 与显卡支持…':on?
  (gpu?gpu+' · D3D11':'Direct3D 11')+' · '+(cudnn?'cuDNN '+cudnn:'cuDNN 未检出（可选）'):
  phase==='error'?'显卡处理不可用，已恢复'+normal:normal
 return `<section class="qualityRow" data-quality="${phase}">
 <span><b>立绘超分</b> <em>Anime4K ×2</em><small title="${esc(hint)}" aria-live="polite">${esc(detail)}</small></span>
 <button type="button" class="qualitySwitch" role="switch" aria-label="立绘超分 Anime4K" aria-checked="${on}" data-act="upscale" ${pending?'disabled':''}>
 <strong>${pending?'检测中':on?'已开启':'已关闭'}</strong><i></i></button></section>`
}

export function portraitRenderer(root,ui,onFailure){
 let generation=0, queue=Promise.resolve()
 const loading=new Map()
 const ready=new Set()
 ui.quality={phase:'off'}
 function display(phase,cudnn,adapter){
  ui.quality={phase,cudnn,adapter}
  const control=root.querySelector('.qualityRow')
  if(control)control.outerHTML=qualitySwitch(ui.quality)
  root.dataset.upscale=phase
 }
 // Serialize mode changes even when a save is imported during the initial probe.
 function configure(enabled){
  const post=()=>request('/api/upscale',{method:'POST',
   headers:{'Content-Type':'application/json','X-Game':'reverie'},body:JSON.stringify({enabled})})
  queue=queue.then(post,post)
  return queue
 }
 function fail(token){
  if(token!==generation)return
  generation++
  ready.clear()
  loading.clear()
  display('error')
  refresh()
  configure(false).catch(()=>{})
  onFailure()
 }
 function preload(url){
  if(!loading.has(url)){
   const image=new Image()
   image.src=url
   const task=image.decode().then(()=>{
    if(loading.get(url)===task){
     loading.delete(url)
     ready.add(url)
    }
   })
   loading.set(url,task)
  }
  return loading.get(url)
 }
 function refresh(){
  const token=generation, enabled=ui.quality.phase==='on'
  for(const img of root.querySelectorAll(targets)){
   if(!img.matches('img.sprite[data-art]'))continue
   const id=img.dataset.art, high=`/upscale/${id}.png`
   const original=`/media/character/${id}/adv/image/${id}.png`
   if(!enabled){
    if(img.getAttribute('src')!==original)img.src=original
    delete img.dataset.pending
    continue
   }
   if(img.getAttribute('src')===high||img.dataset.pending===high)continue
   if(ready.has(high)){img.src=high; continue}
   img.dataset.pending=high
   // Decode separately. Keep the regular image visible and ignore stale work
   // after character, story, setting, or page changes.
   preload(high).then(()=>{
    if(token!==generation||!img.isConnected||img.dataset.art!==id)return
    delete img.dataset.pending
    img.src=high
   }).catch(()=>fail(token))
  }
 }
 root.addEventListener('error',e=>{
  if(ui.quality.phase==='on'&&e.target.matches?.('img.sprite[src^="/upscale/"]'))fail(generation)
 },true)
 async function setEnabled(enabled){
  const token=++generation
  ready.clear()
  loading.clear()
  display(enabled?'checking':'off')
  refresh()
  try{
   const result=await configure(enabled)
   if(token!==generation||!enabled)return
   if(!result.ready)return fail(token)
   display('on',result.cudnn,result.adapter)
   refresh()
  }catch{
   if(enabled)fail(token)
  }
 }
 return {setEnabled,refresh}
}
