// Rebuild only the selected takes. The default is a read-only preflight.
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {file,read,roster,moods} from './art.mjs'
import {selected,selection} from './assemble.mjs'

const {values:arg}=parseArgs({options:{render:{type:'boolean'},ids:{type:'string'}}})
const ids=arg.ids?[...new Set(arg.ids.split(','))]:Object.keys(roster)
const batches=new Map()
for(const id of ids){
 if(!/^\d{6}$/.test(id)||!Object.hasOwn(roster,id))throw Error('Unknown art '+id)
 const groups=new Map()
 for(const mood of moods){
  const {set}=selected(selection,id,mood)
  if(!Object.hasOwn(selection.profiles,set))throw Error('Missing profile '+set)
  if(!groups.has(set))groups.set(set,[])
  groups.get(set).push(mood)
 }
 for(const [set,list] of groups){
  const key=set+'-'+list.join('-')
  if(!batches.has(key))batches.set(key,{set,list,arts:[]})
  batches.get(key).arts.push(id)
 }
}
let total=0
for(const {set,list,arts} of batches.values()){
 const p=selection.profiles[set]
 const root='candidates/'+set
 if(arg.render){
  const script=fileURLToPath(new URL('render.mjs',import.meta.url))
  execFileSync(process.execPath,[script,'--set',set,'--moods',list.join(','),'--ids',arts.join(','),
   '--steps',String(p.steps),'--strength',String(p.strength),'--seed',String(p.seed),
   ...(p.mask?['--mask']:[])],{stdio:'inherit',windowsHide:true})
 }
 const {profile}=read(root+'/settings.json')
 if(profile.model!=='anima-turbo-v1.2'||profile.original||profile.revision!==1||
    Object.entries(p).some(([key,value])=>profile[key]!==value))throw Error('Unexpected settings for '+set)
 for(const id of arts){
  for(const mood of list){
   const path=file(root,id+'-'+mood+'.png')
   if(!existsSync(path))throw Error('Missing '+path)
   const png=readFileSync(path)
   if(png.length<32||png.toString('ascii',1,4)!=='PNG'||
      png.readUInt32BE(16)!==512||png.readUInt32BE(20)!==512)throw Error('Invalid '+path)
   total++
  }
 }
 console.log(set,arts.length*list.length)
}
console.log('Checked',total,'selected outputs for',ids.length,'portraits')
