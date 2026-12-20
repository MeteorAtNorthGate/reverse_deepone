import {btn,esc,icon,num,square} from './ui.mjs'

const groups={all:'全部回想',character:'角色',cabin:'小屋',room:'房间',other:'特别',tutorial:'引导',gacha:'召唤',favorites:'我的收藏'}
const editions={all:'所有版本',zh:'主目录',ja:'日文',old:'旧版'}
const formats={all:'所有类型',video:'有视频',still:'仅静态画面',voice:'有配音',choices:'有选项',missing:'缺失或受损'}
const types={all:'全部素材',image:'图片',video:'视频',voice:'语音',music:'背景音乐',loose:'未引用图片',damaged:'文件异常'}
const issues={empty:'空文件',short:'录音不完整',boxes:'视频不完整',no_frames:'缺少视频帧',end:'图片不完整',header:'格式异常'}
const version=e=>e.number.endsWith('_old')?'old':e.lang.startsWith('ja')?'ja':'zh'
export const edition=e=>editions[version(e)]
const label=e=>groups[e.category]+(e.kind==='adultw'?' W':'')
const family=e=>e.id.split('/').slice(2).join('/').replace(/_old$/,'')
const select=(id,options,current,name)=>`<select id="${id}" aria-label="${name}">${Object.entries(options).map(([k,v])=>
 `<option value="${k}" ${k===current?'selected':''}>${v}</option>`).join('')}</select>`

export function registerScenes(ctx,{cards,stats}){
 const aliases=new Map(ctx.cast.map(c=>[c.id,c]))
 const related=new Map()
 for(const e of cards){
  const cast=aliases.get(e.group)
  e.who=e.names[0]||cast?.name||label(e)
  e.query=[e.id,label(e),...e.names,cast?.query,edition(e)].join(' ').toLowerCase()
  if(!related.has(family(e)))related.set(family(e),[])
  related.get(family(e)).push(e.id)
  ctx.cards.set(e.id,e)
 }
 for(const e of cards)e.variants=related.get(family(e))
 ctx.scenes={cards,stats}
 ctx.ui.extras={category:'all',lang:'all',filter:'all',unread:false,search:'',p:0}
 ctx.ui.files={category:'all',search:'',p:0}
}

function filtered({ui,scenes,s},withRead=false){
 const u=ui.extras, search=u.search.trim().toLowerCase().split(/\s+/)
 const fav=new Set(s.scenes.favorites), read=new Set(s.scenes.read)
 return scenes.cards.filter(e=>{
  if(u.source&&!u.source.ids.has(e.id))return false
  if(!withRead&&u.unread&&read.has(e.id))return false
  if(u.category==='favorites'?!fav.has(e.id):u.category!=='all'&&e.category!==u.category)return false
  if(u.lang!=='all'&&version(e)!==u.lang)return false
  if(u.filter==='video'&&!e.clips||u.filter==='still'&&(!e.images||e.clips)||
    u.filter==='voice'&&!e.voices||u.filter==='choices'&&!e.choices||u.filter==='missing'&&!e.missing&&!e.damaged)return false
  return search.every(part=>u.category==='character'&&/^\d{4}$/.test(part)?e.group===part:e.query.includes(part))
 })
}
export function nextScene(ctx,entry){
 const pool=filtered(ctx,true).filter(e=>e.group===entry.group&&entry.category===e.category&&version(e)===version(entry)&&e.kind===entry.kind)
 const index=pool.indexOf(entry)
 return index<0?null:pool[index+1]?.id??null
}

function page(rows,u,unit,content){
 const last=Math.max(0,Math.ceil(rows.length/7)-1)
 u.p=Math.min(last,Math.max(0,u.p))
 return `<div class="rows">${rows.slice(7*u.p,7*u.p+7).map((e,i)=>content(e,7*u.p+i)).join('')||
 '<p class="empty">没有匹配的条目</p>'}</div>
 <div class="pager"><span>共 ${num(rows.length)} ${unit}</span>${btn('more:first','首页','link','',!u.p)}
 ${btn('more:-1',icon('left',25),'','上页',!u.p)}
 <label><input aria-label="跳到页码" id="jumpPage" type="number" min="1" max="${last+1}" value="${u.p+1}"> / ${last+1}</label>
 ${btn('more:1',icon('right',25),'','下页',u.p===last)}${btn('more:last','末页','link','',u.p===last)}</div>`
}

export function sceneRows(ctx){
 const {ui,s}=ctx
 const read=new Set(s.scenes.read),fav=new Set(s.scenes.favorites)
 return page(filtered(ctx),ui.extras,'篇',e=>`<div class="storyRow">
 ${btn('scene:'+e.id,`<small>${esc(e.number)}<em>${label(e)}　·　${edition(e)}</em></small>
 <span><b>${esc(e.who)}</b><small>${esc(e.names.slice(1).join('　')||('编号 '+(e.group||e.number)))}</small></span>
 <div class="flags">${e.damaged?'<em class="warning">原件受损</em>':''}${read.has(e.id)?'<em>已读</em>':''}${e.choices?'<em>选项</em>':''}${e.clips?`<em class="film">视频 ${e.clips}</em>`:''}
 ${e.images?`<em>图片 ${e.images}</em>`:''}${e.voices?`<em>语音 ${e.voices}</em>`:''}${!e.clips&&!e.images&&!e.voices?'<em>文字</em>':''}</div>${icon('right',23)}`,'rowLink')}
 ${btn('fav:'+e.id,icon('heart',25),'heart '+(fav.has(e.id)?'lit':''),'切换收藏')}</div>`)
}

export function extras(ctx){
 const {s,ui,scenes}=ctx
 if(!scenes)return `<section class="page loading">${ui.loadError?esc(ui.loadError)+btn('extras','重试','minor'):'正在整理回想与本地媒体…'}</section>`
 const {cards,stats}=scenes, u=ui.extras
 if(!cards.length&&!stats.media)return `<section class="page loading">未找到本地素材包
 <small>请将 Reverie.assets.zip 放到程序旁边，或提供 resources/download 目录后重启。</small>
 ${btn('go:archive','返回回想','minor')}</section>`
 const counts={all:cards.length,favorites:s.scenes.favorites.filter(id=>ctx.cards.has(id)).length}
 for(const e of cards)counts[e.category]=(counts[e.category]||0)+1
 return `<section class="page archive annex enter">
 <aside><small>已读　${num(s.scenes.read.length)} / ${num(cards.length)}</small>
 ${Object.entries(groups).map(([key,title])=>btn('scope:'+key,title+`<small>${num(counts[key]||0)}</small>`,'tab '+(u.category===key?'on':''))).join('')}
 ${btn('files',icon('eye',21)+' 素材库　'+num(stats.media),'minor')}
 ${ctx.cards.has(s.scenes.resume?.id)?btn('resumeScene',icon('book',21)+' 继续阅读','primary wide'):''}</aside>
 <article class="frame"><div class="search">${u.source?btn('clearSource',esc(u.source.path.split('/').pop())+'　×','sourceFilter','清除来源筛选') : icon('search',24)}<input id="sceneSearch" aria-label="搜索回想" autocomplete="off" placeholder="编号、人物或关键词" value="${esc(u.search)}">
 ${select('sceneLang',editions,u.lang,'按版本筛选')}${select('sceneFormat',formats,u.filter,'按媒体筛选')}
 <label><input id="sceneUnread" type="checkbox" ${u.unread?'checked':''}> 仅未读</label></div>
 <div id="annexRows">${sceneRows(ctx)}</div></article></section>`
}

export function mediaType(ref){
 if(ref.endsWith('.mp4'))return 'video'
 if(ref.endsWith('.mp3'))return ref.startsWith('sound/')?'music':'voice'
 return 'image'
}
function bytes(n){
 return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'
}
export function registerAssets(ctx,{files,unlinked,issues={},recovered=[]}){
 const loose=new Set(unlinked),fixed=new Set(recovered)
 const counts={all:files.length,loose:loose.size,damaged:Object.keys(issues).length}
 ctx.assets=files.map(([path,size])=>{
  const type=mediaType(path)
  counts[type]=(counts[type]||0)+1
  return {path,size,type,loose:loose.has(path),issue:issues[path],recovered:fixed.has(path)}
 })
 ctx.assetCounts=counts
}
export function fileRows(ctx){
 const u=ctx.ui.files, query=u.search.toLowerCase().trim().split(/\s+/)
 const matches=ctx.assets.filter(e=>(u.category==='damaged'?!!e.issue:u.category==='loose'?e.loose:u.category==='all'||e.type===u.category)&&
  query.every(q=>e.path.toLowerCase().includes(q)))
 ctx.matching=matches
 return page(matches,u,'项',(e,i)=>`<div class="storyRow">${btn('fileView:'+i,
 `<small>${types[e.type]}<em>${bytes(e.size)}</em></small>
 <span><b>${esc(e.path.split('/').pop())}</b><small>${esc(e.path)}</small></span>
 ${e.issue?`<em class="loose">${e.recovered?'可播片段':issues[e.issue]||'异常'}</em>`:''}${e.loose?'<em class="loose">未引用</em>':''}${icon('right',24)}`,'rowLink')}</div>`)
}
export function files(ctx){
 const {ui,assetCounts,scenes}=ctx
 if(!ctx.assets)return '<section class="page loading">正在整理素材目录…</section>'
 const u=ui.files
 return `<section class="page archive annex filePage enter">
 <aside><small>${scenes.stats.source==='pack'?'独立资源包':'本地目录'}　·　只读</small>
 ${Object.entries(types).map(([key,title])=>btn('fileScope:'+key,title+`<small>${num(assetCounts[key]||0)}</small>`,'tab '+(u.category===key?'on':''))).join('')}
 ${btn('go:extras',icon('back',23)+' 成人回想','minor')}</aside>
 <article class="frame"><div class="search">${icon('search',24)}
 <input id="fileSearch" placeholder="按文件名或路径搜索，可用空格组合关键词" aria-label="搜索素材" autocomplete="off" value="${esc(u.search)}">
 ${btn('clearFiles','清空','link')}</div><div id="annexRows">${fileRows(ctx)}</div></article></section>`
}

export function position(reader,path){
 return reader.frames.findIndex(f=>f.voice===path||f.still===path||f.clips?.includes(path))
}

export function fileViewer({ui,s}){
 const {list,index,original}=ui.viewer
 const {path,issue,recovered}=list[index],type=mediaType(path)
 const src=(original?'/scene-media/':'/play-media/')+esc(path)
 const unavailable=['empty','no_frames'].includes(issue)
 const content=unavailable?`<div class="listen"><b>${issues[issue]}</b><small>原文件已保留，没有可播放的数据。</small></div>`:type==='image'?`<img src="${src}" alt="${esc(path)}">`:
  type==='video'?`<video src="${src}" controls autoplay playsinline ${s.settings.sound?'':'muted'}></video>`:
  `<div class="listen">${icon('sound',72)}<b>${esc(path.split('/').pop())}</b><audio src="${src}" controls ${s.settings.sound?'autoplay':''}></audio></div>`
 const line=ui.reader?position(ui.reader,path):-1
 const related=ui.reader?(line>=0?btn('fileLine:'+line,'转到此处','minor'):''):
  list[index].loose?'':btn('locateFile','关联回想','minor')
 const picker=ui.reader?`<select id="filePick" aria-label="本篇素材">${list.map((f,i)=>
  `<option value="${i}" ${index===i?'selected':''}>${types[mediaType(f.path)]}　${esc(f.path.split('/').pop())}</option>`).join('')}</select>`:''
 return `<section class="assetView" role="dialog" aria-modal="true" aria-label="素材预览">
 <div class="assetStage">${content}</div><div class="assetBar">${square('close','back','返回')}
 <span><small>${esc(path)}</small><b>${index+1} / ${num(list.length)}</b></span>
 ${issue&&!unavailable?`<small class="damage">${issues[issue]||'文件异常'}</small>`:''}
 ${recovered?btn('toggleOriginal',original?'播放可读片段':'查看原文件','minor'):''}
 ${picker}${related}${btn('fileStep:-1','上一项','minor','',index===0)}${btn('fileStep:1','下一项','minor','',index+1>=list.length)}</div></section>`
}
