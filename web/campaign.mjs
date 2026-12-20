// Index the ordered campaign, never the numeric script folder (there is a gap after 10009).
export const locations=[
 ['深海病室','aquarium','#77dcfb'],
 ['白曜礼拜堂','tender','#f6dcad'],
 ['紫藤中庭','wood','#d1b6ff'],
 ['暮色守望台','voyage','#fd9a77'],
 ['星轨书库','will','#efbc76'],
 ['潮汐终站','tender','#adc5ed'],
 ['镜海境门','voyage','#6deddf'],
 ['荆棘断桥','will','#ff8a9c'],
 ['霜落棋庭','wood','#c1e5fc'],
 ['晶窟王座','aquarium','#bba1ff'],
 ['蔷薇培育室','will','#6fd9d1'],
 ['湖畔回廊','tender','#dcceb1'],
 ['水下育种园','aquarium','#81d1fa'],
 ['双季镜厅','wood','#dbbaff'],
 ['雪岭温室','voyage','#ffcb7d'],
 ['无名织坊','will','#9be7d8'],
 ['海上观测台','tender','#ffcca4']
].map(([place,music,accent],i)=>({place,music,accent,id:String(i+1).padStart(2,'0')}))

export const battleSongs={
 release:['力の解放','Wall5 Project'],
 duel:['熱き決闘者たち','光宗信吉'],
 clear:['Clear Mind','遠藤正明'],
 overlap:['Overlap','KIMERU']
}
export const basePitch=1.5
export function battleSong(n,choice='auto'){
 if(Object.hasOwn(battleSongs,choice))return choice
 const chapter=Math.floor(n/10)
 if(n%10===9)return chapter%2?'overlap':'clear'
 return (n+chapter)%2?'duel':'release'
}
export function sceneNumber(ui,route){
 if(ui.page==='quest'||ui.page==='battle')return ui.n
 if(ui.page==='story'&&!ui.reader.assets)return route.indexOf(ui.reader.id)
 return -1
}
export function canEnter(r,s,route){
 return Number.isInteger(r?.stage)&&r.stage>=0&&r.stage<=s.stars.length&&route[r.stage]===r.id
}
export function setChapter(ctx,root){
 const {ui,s,route}=ctx
 const n=sceneNumber(ui,route)
 const area=locations[Math.floor(n/10)]
 ctx.area=area
 if(area&&ctx.backdrops.has(area.id)){
  root.dataset.chapter=area.id
  root.style.setProperty('--chapter-art','url("/chapters/'+area.id+'.png")')
  root.style.setProperty('--accent',area.accent)
 }else{
  delete root.dataset.chapter
  root.style.removeProperty('--chapter-art')
  root.style.removeProperty('--accent')
 }
 ctx.theme=ui.page==='battle'?battleSong(n,s.settings.battleSong):area?.music||''
}
export function tune(media,settings,recorded=basePitch){
 // Normal playback uses the tempo-compensated recording. Only a manual change
 // shifts the playback rate. Never apply this to supplied dialogue or music.
 const rate=2**(((settings.pitch??basePitch)-recorded)/12)
 media.preservesPitch=false
 media.defaultPlaybackRate=rate
 media.playbackRate=rate
 return rate
}
export const pitchLabel=value=>(value>0?'+':'')+Number(value).toFixed(1)+' 半音'
