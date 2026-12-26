import {spawn,execFileSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
for(const mode of ['dev','start']){
const base='http://localhost:5000',web=mode==='dev'?'http://localhost:5173':base
for(const url of new Set([base,web]))if(await fetch(url).catch(()=>null))throw Error('Occupied '+url)
const proc=spawn('cmd.exe',['/d','/c','npm.cmd run '+mode],{windowsHide:true,stdio:'inherit'})
try{
for(let i=0;i<100;i++){
if(proc.exitCode!==null)throw Error('server exited')
if(await fetch(web+'/api/health').then(r=>r.ok).catch(()=>false))break
await sleep(500)
}
for(const url of new Set([base,web])){
const r=await fetch(url+'/api/health')
assert.equal(r.status,200)
assert.deepEqual(await r.json(),{status:'ok'})
console.log(url,'200 ok',r.headers.get('x-request-id'))
}
if(mode==='start'){
for(const path of ['/ws','/api/no','/assets/missing.js','/missing.png']){
const r=await fetch(base+path)
console.log(path,r.status,r.headers.get('content-type'))
assert.equal(r.status,404)
}
assert.equal((await fetch(base+'/dashboard')).status,200)
}
const html=execFileSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless','--no-first-run','--disable-background-networking','--user-data-dir='+resolve('.tmp/chrome-'+mode),'--virtual-time-budget=6000','--dump-dom',web],{encoding:'utf8',windowsHide:true,timeout:35000,stdio:['ignore','pipe','ignore']})
console.log(html.replace(/<[^>]*>/g,' ').slice(-400))
assert(html.includes('Healthy'))
}finally{
if(proc.exitCode===null)execFileSync('taskkill',['/pid',String(proc.pid),'/t','/f'])
await sleep(1200)
for(const url of new Set([base,web]))assert.equal(await fetch(url).catch(()=>null),null)
console.log(mode,'stopped')
}
}
