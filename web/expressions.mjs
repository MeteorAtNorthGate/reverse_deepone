import {sprite,esc,focus,btn} from './ui.mjs'

const labels={normal:'原画',smile:'微笑',sad:'难过',anger:'生气',surprise:'惊讶',shy:'害羞'}
const pct=n=>(n/12).toFixed(5)+'%'

// Both layers share the same 1200-unit canvas, anchor, tint and motion.
// Cropped face strips are transparent everywhere the original should show.
export function face(art,faces,mood){
 const row=faces?.[art]
 if(!row)return ''
 const [x,y,size,moods,url]=row
 const slot=moods.indexOf(mood)
 const css=`left:${pct(x)};top:${pct(y)};width:${pct(size)};height:${pct(size)};background-image:url(${url});background-size:${moods.length*100}% 100%;background-position:${Math.max(0,slot)*100/Math.max(1,moods.length-1)}% 0`
 return `<span class="facePatch" data-mood="${slot<0?'normal':mood}" aria-hidden="true" style="${css}"></span>`
}

export function hero(art,faces){
 const [x,y]=focus(art)
 return `<span class="pose heroPlace portrait" style="--fx:${x}%;--fy:${y}%">${sprite(art,'hero')}${face(art,faces,'normal')}</span>`
}

export function actor(art,style,dim,faces,mood){
 return `<span class="pose actorPlace${dim?' dim':''}" style="${style}">${sprite(art,'actor')}${face(art,faces,mood)}</span>`
}

export function preview(ctx){
 const role=ctx.cast.find(r=>r.id===ctx.ui.castId)
 if(!ctx.faces?.[role?.art])return ''
 const forms=Object.keys(ctx.faces).filter(id=>id.startsWith(role.id)).sort()
 const art=forms.includes(ctx.ui.faceArt)?ctx.ui.faceArt:role.art
 const tile=ctx.faces[art]
 const [x,y,size,moods]=tile
 const center=`--fx:${pct(x+size/2)};--fy:${pct(y+size/2)}`
 const tabs=forms.length>1?`<span>立绘</span>${forms.map(id=>btn('faceArt:'+id,id.slice(-2),
   id===art?'selected':'','查看立绘 '+id,id===art)).join('')}`:''
 return `<div class="faceTabs"><b>${esc(role.name)}</b><small>NO. ${art}</small>${tabs}</div>
 <div class="faceGrid" aria-label="${esc(role.name)}的表情">${['normal',...moods].map(mood=>
  `<figure><div class="faceWindow"><span class="pose portrait" style="${center}">${sprite(art,'sampleFace')}${face(art,ctx.faces,mood)}</span></div><figcaption>${labels[mood]}</figcaption></figure>`
 ).join('')}</div>`
}
