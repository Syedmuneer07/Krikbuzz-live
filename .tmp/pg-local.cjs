const fs=require('node:fs'),{execFileSync:run}=require('node:child_process'),path=require('node:path')
const dir=path.resolve('.tmp/step2pg'), bin='C:/Program Files/PostgreSQL/17/bin/',port='56439',pw=dir+'.pw'
function pg(name,...args){run(bin+name+'.exe',args,{stdio:'ignore',windowsHide:true})}
try{
if(process.argv[2]==='stop'){pg('pg_ctl','-D',dir,'-m','fast','stop');process.exit()}
if(!fs.existsSync(dir)){
fs.writeFileSync(pw,require('node:crypto').randomBytes(24).toString('hex'),{flag:'wx'})
pg('initdb','-D',dir,'-A','scram-sha-256','-U','krikbuzz','--pwfile='+pw,'-E','UTF8','--locale=C')
}
const password=fs.readFileSync(pw,'utf8')
if(process.argv[2]==='init'){
pg('pg_ctl','-D',dir,'-o','-p '+port+' -h 127.0.0.1','-l',dir+'.log','start')
process.env.PGPASSWORD=password
for(const name of ['krikbuzz_dev','krikbuzz_test'])pg('createdb','-h','127.0.0.1','-p',port,'-U','krikbuzz',name)
console.log("Local isolated cluster initialized")
}else{
const url='postgresql://krikbuzz:'+password+'@127.0.0.1:'+port+'/krikbuzz_'
Object.assign(process.env,{DATABASE_ENABLED:'true',NODE_ENV:'development',DATABASE_URL:url+'dev',DIRECT_URL:url+'dev',DEV_DATABASE_HOST:'127.0.0.1',TEST_DATABASE_URL:url+'test',TEST_DATABASE_HOST:'127.0.0.1'})
if(process.argv[2]==='probe'){
run(process.execPath,['.tmp/step2probe.mjs'],{stdio:'inherit'})
}else for(const cmd of process.argv.slice(2))run('cmd.exe',['/d','/c','npm.cmd run '+cmd],{stdio:'inherit'})
}
}catch{console.error('Local operation failed');process.exitCode=1}
