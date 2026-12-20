// Coordinates are in a 128x128 square around the detected face. Screen left is x = 0.
import {boxes,points,canvas,clamp,Path2D} from './art.mjs'

const mean=(list)=>list[0].slice(0,2).map((_,j)=>list.reduce((s,x)=>s+x[j],0)/list.length)
export const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const two=(n)=>Math.round(n*100)/100
const skipLeft=new Set(['191804','190504'])
const skipRight=new Set(['100902','101703','180304','190504'])
const tilt={'100902':-.38,'180304':.28,'191804':.04,'190504':.12,'101703':.04}
const mouths={'190504':[58.7,82.3],'191904':[61.5,86.7],'180304':[53.3,81.8],
 '101502':[64.1,87.3],'100403':[67.1,85.5],'194504':[58,84.6]}

export function locate(id){
 const [cx,cy]=boxes[id],x=Math.round(cx)-64,y=Math.round(cy)-64
 const p=points[id].map(([px,py,conf])=>[two(px-x),two(py-y),conf])
 const centers=[mean(p.slice(11,17)),mean(p.slice(17,23))]
 const angle=tilt[id]??Math.atan2(centers[1][1]-centers[0][1],centers[1][0]-centers[0][0])
 const span=clamp(length(...centers),32,54)
 const eyes=centers.map(([x,y],i)=>{
  const start=11+i*6
  const w=clamp(length(p[start],p[start+2]),11,30)
  const h=clamp(length(p[start+1],p[start+4]),5,25)
  const visible=!(i?skipRight:skipLeft).has(id)
  const confidence=mean(p.slice(start,start+6).map(row=>[row[2],0]))[0]
  return {x,y,w,h,i,visible,confidence,brow:mean(p.slice(5+i*3,8+i*3))}
 })
 const [mx,my]=mouths[id]??mean(p.slice(24,28))
 const drop=-(p[2][0]-mx)*Math.sin(angle)+(p[2][1]-my)*Math.cos(angle)
 const mouth={x:mx,y:my,w:clamp(length(p[24],p[26]),6,24),
    h:clamp(length(p[25],p[27]),.8,14),space:clamp(drop,6,21),visible:id!=='180804'}
 if(id==='101502')Object.assign(mouth,{w:21,h:8,space:9})
 return {id,x,y,angle,eyes,mouth,span,p}
}

export function withRotation(ctx,x,y,r,fn){
 ctx.save()
 ctx.translate(x,y)
 ctx.rotate(r)
 fn(ctx)
 ctx.restore()
}
export function ellipse(ctx,x,y,w,h,fill,angle=0){
 ctx.beginPath()
 ctx.ellipse(x,y,w,h,angle,0,Math.PI*2)
 ctx.fillStyle=fill
 ctx.fill()
}
export function radial(ctx,x,y,w,h,color,edge=0,r=0){
 withRotation(ctx,x,y,r,()=>{
  ctx.scale(w,h)
  const g=ctx.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,color)
  g.addColorStop(edge,color)
  // Skia interpolates unpremultiplied gradient stops. Transparent black would
  // leave a dark ring around light skin, even on a fully opaque background.
  g.addColorStop(1,color==='white'?'rgba(255,255,255,0)':color.replace(/,[^,]*\)$/,',0)'))
  ctx.fillStyle=g
  ctx.fillRect(-1,-1,2,2)
 })
}

// Original props survive because their coverage is removed from the final layer.
// These boundaries follow pixels in the supplied flattened PNGs, not guessed ADV offsets.
const protect={
 '195104':['M0 128V40L27 55L40 81L51 91L65 101L88 90L94 57L99 50L128 53V128Z'],
 '194304':['M0 128V56L25 74L42 83L31 77L51 95L89 90L94 77L81 81L97 69L86 74L109 54L128 44V128Z',
   'M18 20L46 51L62 69L61 48L55 40L73 49L87 39L89 44L92 25Z',
   'M52 71L61 81L57 84L51 79Z'],
 '194504':['M48 76L53 72L55 80L50 79Z','M0 0H128V128H86L90 64L94 43L85 51L80 41L69 58L65 49L69 62L56 53L57 60L42 47L37 42L35 53L36 72L32 63L28 55L0 62Z'],
 '194604':['M0 0H128V94L89 96L86 81L75 88L82 80L80 68L87 70L94 54L98 44L84 39L69 42L74 61L80 71L61 59L54 51L58 64L47 49L33 51L30 58L38 76L47 80L38 80L0 77Z'],
 '196204':['M0 0H128V128H86L89 88L91 64L95 54L91 47L85 47L74 55L72 41L70 55L69 51L67 61L62 55L55 47L58 57L51 51L37 40L39 49L35 50L31 31L30 53L38 73L0 84Z',
   'M91 47Q93 79 78 106Q86 81 87 64L89 56Z'],
 '196404':['M0 128V51L29 71L31 73L42 76Q47 79 47 92L71 103L85 91L99 79L96 79L108 65L98 72L105 56L112 39L128 43V128Z',
   'M0 0H128V39L94 41L89 36L72 42L68 60L69 50L65 61L61 58L52 71L52 64L44 55L31 61L30 68L18 50L0 63Z'],
 '194904':['M0 128V55L17 66L33 77L25 72L39 79L41 82L35 87L43 84L45 89L50 90L50 98L64 105L128 110V128Z',
   'M128 0V108L89 107L92 73L89 45L86 64L87 39L70 38L59 49L68 51L57 51L62 56L50 53L56 59L38 55L29 60L18 42L0 53V0Z'],
 '192204':['M0 0H128V128H70L84 82L94 63L97 46L80 32L69 48L64 60L67 48L60 57L58 43L51 60L47 47L40 46L40 40L31 54L30 65L34 84L39 88L32 97L0 126Z'],
 '196304':['M0 0H128V98L81 86L92 77L82 81L99 66L90 69L102 56L100 47L94 54L97 49L80 30L78 41L74 53L67 51L75 56L71 59L77 67L65 62L70 70L56 54L51 46L49 34L46 26L30 47L30 58L36 69L46 81L33 73L47 85L0 83Z'],
 '105703':['M0 0H128V128H74L85 83L95 68L104 65L96 50L81 47L77 60L79 72L73 51L74 42L63 32L51 43L37 42L30 51L31 63L23 61L28 82L21 94L0 94Z'],
 '104503':['M0 0H128V99L81 88L98 69L91 70L99 64L90 59L91 39L84 54L65 69L74 52L58 66L54 75L57 65L48 69L59 60L63 33L52 44L48 40L44 45L41 42L36 43L34 47L30 54L31 67L43 82L0 82Z'],
 '101902':['M0 0H128V128H90L87 70L80 73L87 65L90 44L83 40L73 44L69 34L63 49L61 39L53 60L50 50L40 42L43 59L35 52L39 59L30 67L31 74Q39 83 48 74L41 82L34 82L0 78Z'],
 '192004':['M53 77L59 72L59 82L55 82L52 80Z'],
 '101502':['M0 128V76L37 84L43 89L49 80L45 89Q50 92 65 94L87 103L96 92L128 82V128Z',
   'M26 0H104L77 48L67 56L60 70L64 56L59 62L64 50L56 58L54 49L55 54L44 45Z'],
 '190704':['M0 128V91L38 90L40 88L47 90L49 88L52 89L57 101L74 117L90 126L128 126V128Z'],
 '100403':['M0 0H128V128H104L89 86L95 54L88 74L87 52L92 45L81 44L73 38L66 51L63 37L57 53L52 33L38 25L34 44L42 56L34 48L34 61L29 66L37 74L47 81L35 76L17 84L0 89Z'],
 '100902':['M0 0H128V82L76 79L65 70L58 60L49 47L43 28L29 22L34 42L27 59L15 76L0 84Z','M28 24L48 35L51 49L36 47Z'],
 '101703':['M0 0H128V128H75L75 94L88 79L92 68L72 73L78 67L68 72L69 64L64 69L56 48L55 39L41 55L32 61L44 85L35 78L0 75Z'],
 '180304':['M0 0H128V98L94 84L72 75L60 69L49 52L30 32L30 48L22 62L21 90L0 96Z'],
 '191804':['M0 0H128V15L86 28L75 46L69 52L63 40L58 54L64 74L55 66L48 73L49 64L42 72L42 62L34 86L0 91Z'],
 '180804':['M0 83Q42 80 59 82Q85 82 113 95L128 95V128H0Z','M54 0L70 59L76 72L87 26L101 10L112 58L128 74V0Z'],
 '190504':['M0 0H128V83L93 74L91 76L96 68L84 75L83 71L76 74L80 68L69 72L71 66L62 70L65 64L53 66L50 62L45 66L26 64L0 70Z','M0 128V104L45 95L57 88L66 90L88 110L118 116V128Z'],
 '191904':['M0 128V98L53 94L62 86L67 87L76 97L128 104V128Z'],
 '105803':['M0 0H128V86L89 64L79 64L71 67L66 65L57 71L59 63L50 67L50 49L40 23L27 62L14 81L0 86Z'],
 '102402':['M0 0H128V-2Q83 51 51 51L11 59L0 59Z'],
 '101202':['M0 0H128V62L86 44L79 62L71 51L62 46L67 55L48 41L45 26L24 55L0 58Z'],
 '102903':['M0 0H128V42L83 51L71 49L64 43L69 54L61 50Q72 74 86 80Q64 70 54 43L50 24L45 15L42 46L36 36L29 51L23 53L36 79L18 63L0 88Z'],
 '190404':['M0 0H128V70L98 79L97 48L84 54L79 56L73 50L78 59L65 48L58 29L55 17L58 49L51 44L45 34L44 49L33 45L36 78L0 66Z'],
 '100802':['M0 0H128V28Q108 41 94 37L66 46L60 31L46 12L36 43L20 57L0 63Z'],
 '101102':['M0 0H128V48L104 56L98 46L91 57L86 46L74 55L60 48L62 54L51 47L57 58L51 54L46 45L35 49L24 68L0 74Z'],
 '102502':['M0 0H128V37L96 49L88 42L77 60L80 68L61 57L40 23L35 49L22 66L0 78Z'],
 '103103':['M0 0H128V32L84 34L66 40L59 42L51 46L40 47L35 37L26 67L0 68Z'],
 '102102':['M0 0H128V16L78 39L53 63L48 57L38 40L34 60L26 53L0 64Z'],
 '180704':['M0 0H128V34L98 22L61 39L45 51L32 53L9 65L0 66Z']
}
protect['102904']=protect['102905']=protect['102903']
const lines={
 '105703':[[1.2,'M59 8Q58 53 85 85M75 28L64 50']],
 '100802':[[1.65,'M24 56Q28 80 40 74Q54 71 54 63Q59 61 64 65Q69 71 85 65Q94 62 94 49'],[1.2,'M17 56L32 61M91 50L102 45']],
 // Half-rim glasses. The upper dark contours belong to the moving eyelashes.
 '101102':[[2.6,'M30 53L32 66Q39 69 48 70L50 64Q55 62 60 67L61 72L81 75L90 65L98 61'],[1.5,'M50 60L50 64M60 67L61 62M86 72L98 67']],
 '102502':[[1.6,'M31 59Q31 71 43 69L60 67L66 61Q70 59 76 64L89 63Q98 62 97 49']],
 '103103':[[1.25,'M12 42C27 46 41 59 78 65Q92 65 109 46M15 32Q50 52 66 47']],
 '180704':[[1.25,'M78 7Q64 68 32 100']]
}
export function hasObstruction(id){
 return !!(protect[id]||lines[id])
}
export function obstruction(g){
 const ctx=canvas(256)
 ctx.scale(2,2)
 ctx.fillStyle=ctx.strokeStyle='white'
 for(const path of protect[g.id]||[])ctx.fill(new Path2D(path))
 // Only a sliver of this iris shows through an opening between two locks.
 if(g.id==='105803'){
  ctx.globalCompositeOperation='destination-out'
  ctx.fill(new Path2D('M79.6 43.5L83 42Q85 52 84 59L76 61L76 57L78 54Z'))
  ctx.globalCompositeOperation='source-over'
 }
 for(const [width,path] of lines[g.id]||[]){
  ctx.lineWidth=width
  ctx.lineJoin=ctx.lineCap='round'
  ctx.stroke(new Path2D(path))
 }
 return ctx.canvas
}
