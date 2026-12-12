// Supervise the tool's entire process group, including bcftools/PLINK children.
const fs = require('node:fs/promises')
const path = require('node:path')
const {spawn,execFile} = require('node:child_process')
const exec = require('node:util').promisify(execFile)

async function usage(dir) {
  const {stdout}=await exec('du',['--bytes','--summarize',dir])
  return Number(stdout.split(/\s/)[0])
}

async function checkSpace(cfg,dir) {
  const stat=await fs.statfs(dir,{bigint:true})
  if (stat.bavail*stat.bsize < BigInt(cfg.minFreeBytes) || await usage(dir)>cfg.maxStageBytes)
    throw new Error('Private staging space limit reached')
}

function commands(cfg,dir) {
  const deadline=Date.now()+cfg.maxMinutes*60000
  return async (command,args,options={})=>{
    await checkSpace(cfg,dir)
    if (Date.now()>=deadline) throw new Error('Extraction time limit reached')
    // flock survives a worker restart while its child is still writing to staging
    const child=spawn('flock',['--shared',path.join(dir,'.active'),command,...args],{
      ...options,detached:true,stdio:['ignore','ignore','pipe']})
    let tail='', checking=false, failure
    child.stderr.setEncoding('utf8')
    child.stderr.on('data',chunk=>{tail=(tail+chunk).slice(-4096)})
    const monitor=setInterval(async ()=>{
      if (checking || child.exitCode!==null || child.signalCode!==null) return
      checking=true
      try {
        if (Date.now()>=deadline) throw new Error('Extraction time limit reached')
        await checkSpace(cfg,dir)
      } catch (e) {
        failure=e
        try { process.kill(-child.pid,'SIGKILL') } catch { /* exited during the check */ }
      } finally { checking=false }
    },5000)
    try {
      await new Promise((resolve,reject)=>{
        child.once('error',reject)
        child.once('close',(code,signal)=>{
          if (failure) reject(failure)
          else if (code!==0) reject(Object.assign(new Error(path.basename(command)+' failed: '+(tail || signal || code)),{code}))
          else resolve()
        })
      })
    } finally { clearInterval(monitor) }
  }
}
module.exports={commands,usage}
