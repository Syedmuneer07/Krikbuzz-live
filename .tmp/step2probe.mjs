import {createServer} from 'node:http'
import {once} from 'node:events'
import {createApp} from '../apps/api/dist/app.js'
import {loadConfig} from '../apps/api/dist/env.js'
import {database,disconnect} from '../apps/api/dist/lib/prisma.js'
import assert from 'node:assert/strict'
const config=loadConfig()
const server=createServer(createApp(config)).listen(0,'127.0.0.1')
await once(server,'listening')
try{
for(const path of ['health','ready']){
const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path)
const body=await r.json()
console.log(path,r.status,body)
assert.equal(r.status,200)
assert.deepEqual(body,path==='health'?{status:'ok'}:{status:'ready',database:'connected'})
}
const row=await database(config).match.findUniqueOrThrow({where:{id:'demo'},select:{title:true,status:true,currentSeq:true,oversLimit:true}})
console.log(row)
} catch{process.exitCode=1}finally{server.close();await disconnect()}
