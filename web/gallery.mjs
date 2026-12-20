import {byId} from './game.mjs'
import {btn,esc,icon,sprite,portrait,astro} from './ui.mjs'

// The pack has no separate name table. A group usually shares one main speaker.
export function castIndex(catalog,portraits){
 const groups=new Map()
 for(const [id,art] of Object.entries(portraits)){
   groups.set(id,{id,art,aliases:new Map(),stories:0})
 }
 for(const entry of catalog){
    const role=groups.get(entry.group)
    if(entry.category!=='character'||!role)continue
    role.stories++
    const first=entry.names[0]
    if(first)role.aliases.set(first,(role.aliases.get(first)||0)+1)
 }
 return [...groups.values()].map(r=>{
   const aliases=[...r.aliases].sort((a,b)=>b[1]-a[1]).map(a=>a[0])
   return {...r,name:byId[r.id]?.name||aliases[0]||r.id,
     query:[r.id,r.art,byId[r.id]?.name,...aliases].join(' ').toLowerCase()}
 })
}
export const perPage=15
export function listCast(ctx){
 const {ui,cast}=ctx
 const rows=cast.filter(r=>r.query.includes(ui.castFilter.trim().toLowerCase()))
 const last=Math.max(0,Math.ceil(rows.length/perPage)-1)
 ui.castPage=Math.max(0,Math.min(ui.castPage,last))
 const list=rows.slice(ui.castPage*perPage,(ui.castPage+1)*perPage)
 if(!list.length)ui.castId=''
 else if(!list.some(r=>r.id===ui.castId))ui.castId=list[0].id
 return `<div class="castTiles">${list.map(r=>btn('portrait:'+r.id,
   `<div>${portrait(null,r.id,'',r.art)}</div><b>${esc(r.name)}</b><small>${r.id}</small>`,
   'tile '+(r.id===ui.castId?'selected':''),r.name)).join('')||'<p>没有匹配的角色</p>'}</div>
   <div class="pager"><span>共 ${rows.length} 人</span>
    ${btn('castPage:-1',icon('left',25),'','上一页',ui.castPage===0)}
    ${ui.castPage+1} / ${last+1}
    ${btn('castPage:1',icon('right',25),'','下一页',ui.castPage===last)}
   </div>`
}
export function castDetail({ui,cast,faces}){
 const r=cast.find(r=>r.id===ui.castId)
 if(!r)return ''
 return `<div class="castArt">${astro()}${sprite(r.art)}
 ${faces?.[r.art]?btn('showFaces','表情一览','minor faceButton','查看原画与表情差分'):''}</div>
 <div class="castName"><h2>${esc(r.name)}</h2><small>NO. ${r.id}　 /　${r.art}</small></div>
 <div class="goRow">${byId[r.id]?btn('detail:'+r.id,'角色详情','minor'):''}
 ${btn('related:'+r.id,r.stories?'角色故事 · '+r.stories:'相关故事','primary')}</div>`
}
export function gallery(ctx){
 const list=listCast(ctx)
 return `<section class="gallery page enter">
 <aside id="castDetail">${castDetail(ctx)}</aside>
 <article><div class="search">${icon('search',25)}<input id="castFilter" placeholder="搜索人物名字或编号" aria-label="搜索人物" value="${esc(ctx.ui.castFilter)}">
 ${btn('extrasCast','成人回想　18+','minor')}${btn('go:archive','故事目录　›','minor')}</div>
 <div id="castList">${list}</div></article></section>`
}
