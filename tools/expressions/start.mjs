// Private authoring process, launched explicitly in the lab. No game runtime dependency.
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {existsSync,writeFileSync} from 'node:fs'
import {lab,file} from './art.mjs'

const program=file('cuda','sd-server.exe')
const model=file('downloads','anima-turbo-v1.2.safetensors')
const llm=file('downloads','qwen_3_06b_base.safetensors')
const vae=file('downloads','qwen_image_vae.safetensors')
for(const path of [program,model,llm,vae])if(!existsSync(path))throw Error('Missing '+path)
const key=file('runner.key')
if(!existsSync(key))writeFileSync(key,randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600})
const child=spawn(program,[
 '--listen-ip','127.0.0.1','--listen-port','18746','--api-key-file',key,
 '--model-dir',file('downloads'),'--autodl','off','--no-media-view','--log-level','info',
 '--diffusion-model',model,'--llm',llm,'--vae',vae,
 '--attn-type','flash','--cfg-scale','1','--sampling-method','euler','--steps','12'
],{cwd:lab,stdio:'inherit',windowsHide:true})
process.on('SIGINT',()=>child.kill())
process.on('SIGTERM',()=>child.kill())
child.once('exit',code=>{process.exitCode=code??0})
