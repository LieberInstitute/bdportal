const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')
const {promisify} = require('node:util')
const execFile = promisify(require('node:child_process').execFile)
const {permitted} = require('./api')
const {commands,usage} = require('./limits')
const script = (cfg,name) => path.join(cfg.pipeline,name)
const sum = async file => crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex')

async function readList(file) {
  const text = await fs.readFile(file,'utf8')
  return text.trim() ? text.trim().split(/\r?\n/) : []
}

async function collectAddon(cfg, product, spec, roster, eligible, work, payload, run) {
  const root = path.join(work,product)
  const reports = path.join(root,'reports')
  const flag = product === 'typed' ? '--vcf' : '--idat'
  const foundFile = path.join(reports, ...(product === 'idat' ? ['IDAT'] : []),'found.lst')
  const report = {donors:[], omitted:{}}
  const wanted = []
  for (const br of spec.brnums) {
    if (eligible.has(br)) wanted.push(br)
    else report.omitted[br] = roster.holds[br] || 'No reviewed preferred assay for this product'
  }
  if (!wanted.length) return report
  const input = path.join(work,product+'-donors')
  await fs.writeFile(input,wanted.join('\n')+'\n')
  const cli = script(cfg,'subset_unimputed.sh')
  const options = [flag,'--jobs','1','--threads','1','--genobase',cfg.genobase]
  const productReport = path.dirname(foundFile)
  // preflight records missing/ambiguous assignments; rerun on verified donors only
  try {
    await run(cli,[...options,'--allow-missing','--preflight-only',input,root])
  } catch (e) {
    if (e.code !== 3 && e.code !== 2) throw e
    if (e.code === 2) {
      const conflicts = product === 'typed' ? 'duplicate_sources.lst' : 'malformed_pairs.tsv'
      const rows = await readList(path.join(productReport,conflicts))
      if (!rows.length) throw e
      for (const line of rows) {
        const br = product === 'typed' ? line : line.split('\t')[1]
        report.omitted[br] = 'Ambiguous source or incomplete pair'
      }
    }
  }
  const found = new Set(await readList(foundFile))
  const deliver = wanted.filter(br=>found.has(br) && !report.omitted[br])
  for (const br of wanted) {
    if (!deliver.includes(br)) report.omitted[br] ??= 'Preferred assay absent from product'
  }
  if (!deliver.length) return report
  await fs.writeFile(input,deliver.join('\n')+'\n')
  const result = root+'-delivery'
  await run(cli,[...options,input,result])
  const data=path.join(result,product === 'typed' ? 'batches' : 'IDAT')
  await fs.rename(data,path.join(payload,product))
  report.donors=deliver.map(br=>eligible.get(br))
  return report
}

async function donorInventory(query, donors, portal, split) {
  const sql=`select s.brint,s.genotype_id,i.geno_id,i.brint as mapped,i.gt_check,i.batch,
      i.preferred,i.call_rate,i.arr_type,i.arr_ver from subjects s
    left join gt_info i on i.geno_id=s.genotype_id where s.brint=any($1::int[])
    order by s.brint`
  const ids=donors.map(br=>Number(br.slice(2)))
  const rows=(await query(sql,[ids])).rows
  // on DEV also require the same preferred donor, assay and batch in the live portal
  const current=await portal.query(split ?
    `select s.brint,s.genotype_id,g."array" as batch from subjects s
     join gt_inventory g on g."BrNum"=s.brnum and g."genoID"=s.genotype_id
     where s.brint=any($1::int[]) and s.genotyped and s.dropped is not true
       and g.preferred='yes'` :
    `select brint,genotype_id from subjects
     where brint=any($1::int[]) and genotyped and dropped is not true`,[ids])
  const active=new Map(current.rows.map(r=>[r.brint,r]))
  return rows.filter(r=>{
    const donor=active.get(r.brint)
    return donor && donor.genotype_id===r.genotype_id && (!split || donor.batch===r.batch)
  })
}

async function extract(job,cfg,dir,query,portal,authorized) {
  const releaseFile=path.join(cfg.release,'release.json')
  const mapping=path.join(cfg.genobase,'geno2brnum.tab')
  if (await sum(releaseFile) !== job.spec.release || cfg.releaseHash !== job.spec.release)
    throw new Error('Release revision changed')
  const release=JSON.parse(await fs.readFile(releaseFile))
  if (await sum(mapping) !== release.mapping) throw new Error('Preferred mapping changed')
  const spec=job.spec
  const eligible=new Map(Object.entries({...release.roster.addonAssays,...release.roster.assays})
    .map(([assay,a])=>[a.brnum,{assay,brnum:a.brnum,batch:a.batch}]))
  const inventory=await donorInventory(query,spec.brnums,portal,!!cfg.database)
  const checked=new Map(inventory.map(row=>['Br'+String(row.brint).padStart(4,'0'),row]))
  const omitted={}
  for (const br of spec.brnums) {
    const entry=eligible.get(br), row=checked.get(br)
    if (release.roster.holds[br]) omitted[br]=release.roster.holds[br]
    else if (!entry) omitted[br]='No reviewed preferred assay in release roster'
    else if (!row?.geno_id || row.geno_id!==entry.assay || !row.preferred ||
             row.brint!==row.mapped || row.gt_check===false || row.batch!==entry.batch)
      omitted[br]='Preferred assay absent, disputed or inconsistent with current inventory'
    else {
      entry.callRate=row.call_rate
      entry.arrayType=row.arr_type
      entry.arrayVersion=row.arr_ver
      entry.gtChecked=row.gt_check
    }
    if (omitted[br]) eligible.delete(br)
  }
  const run=commands(cfg,dir)
  const work=await fs.mkdtemp(path.join(dir,'attempt-'))
  const payload=path.join(work,'payload')
  await fs.mkdir(payload)
  try {
    const manifest={job:job.id,release:release.release,scope:cfg.scope,intervals:cfg.intervals,
      request:spec,products:{}}
    const imputed=spec.products.filter(p=>['vcf','bcf','pgen'].includes(p))
    const verified=spec.brnums.filter(br=>eligible.has(br))
    if (imputed.length && verified.length) {
      const donors=path.join(work,'donors')
      const output=path.join(work,'imputed')
      await fs.writeFile(donors,verified.join('\n')+'\n')
      const args=['release','--release',cfg.release,'--mapping',mapping,'--allow-missing',
        '--maf-min',String(spec.mafMin),'--maf-population',spec.mafPopulation,'--r2-min',String(spec.combinedR2Min)]
      if (spec.allowGuarded) args.push('--allow-guarded')
      if (imputed.includes('pgen')) args.push('--pgen')
      await run(script(cfg,'subset_merge_imputed.sh'),[...args,donors,output],{
        env:{...process.env,RELEASE_PYTHON:cfg.python,PYTHONDONTWRITEBYTECODE:'1'}})
      const r=JSON.parse(await fs.readFile(path.join(output,'manifest.json')))
      const extensions={vcf:['vcf.gz','vcf.gz.csi'],bcf:['bcf','bcf.csi'],pgen:['pgen','psam','pvar']}
      for (const product of imputed) {
        manifest.products[product]={donors:r.donors.map(d=>eligible.get(d.brnum)),omitted:{...omitted,...r.omitted},counts:r.counts}
        if (r.counts.delivered) {
          for (const ext of extensions[product]) {
            const file='genotypes.'+ext
            await fs.rename(path.join(output,file),path.join(payload,file))
          }
        }
      }
      if (r.counts.delivered) await fs.rename(path.join(output,'variants.jsonl.gz'),path.join(payload,'variants.jsonl.gz'))
    }
    for (const product of imputed) manifest.products[product] ??= {donors:[],omitted,counts:{delivered:0}}
    for (const product of spec.products.filter(p=>['typed','idat'].includes(p))) {
      manifest.products[product]=await collectAddon(cfg,product,spec,release.roster,eligible,work,payload,run)
    }
    for (const report of Object.values(manifest.products)) Object.assign(report.omitted,omitted)
    await fs.writeFile(path.join(payload,'manifest.json'),JSON.stringify(manifest,null,2))
    const archive=path.join(work,'download.tar')
    if (await usage(payload)>cfg.maxArchiveBytes) throw new Error('Archive exceeds configured limit')
    await run('tar',['-cf',archive,'-C',payload,'.'])
    if ((await fs.stat(archive)).size > cfg.maxArchiveBytes) throw new Error('Archive exceeds configured limit')
    // archive creation can be long, so recheck inputs and access before publishing
    if (JSON.stringify(await donorInventory(query,spec.brnums,portal,!!cfg.database)) !== JSON.stringify(inventory))
      throw new Error('Donor inventory changed during extraction')
    if (await sum(mapping) !== release.mapping || await sum(releaseFile) !== job.spec.release)
      throw new Error('Release inputs changed during extraction')
    if (!await authorized()) throw new Error('Permission revoked')
    await fs.rename(archive,path.join(dir,'download.tar'))
  } finally {
    await fs.rm(work,{recursive:true,force:true})
  }
}

// A session advisory lock serializes srv16 workers and is released on disconnect.
// A running job left by a stopped worker can be recovered from its persisted spec.
async function tick(client,cfg,notify,portal=client) {
  if (cfg.database && portal===client) throw new Error('Separate primary database required')
  const query=(sql,args)=>client.query(sql,args)
  const allowed=async login=>await permitted(query,login) &&
    (portal===client || (await portal.query('select 1 from useracc where login=$1',[login])).rowCount===1)
  const lock=await query("select pg_try_advisory_lock(hashtext('bdportal-genotype-worker')) as owned")
  if (!lock.rows[0].owned) return false
  try {
    const expired=await query("select id from genotype_job where expires_at <= now() and state <> 'expired' limit 1")
    if (expired.rowCount) {
      const id=expired.rows[0].id
      await fs.rm(path.join(cfg.spool,id),{recursive:true,force:true})
      await query("update genotype_job set state='expired' where id=$1",[id])
      return true
    }
    const due=await query("select * from genotype_job where state in ('ready','failed') and not notified and notify_after<=now() order by created_at limit 1")
    if (due.rowCount) {
      const job=due.rows[0]
      try {
        if (await allowed(job.login)) await notify(job)
        await query('update genotype_job set notified=true where id=$1',[job.id])
      } catch {
        await query("update genotype_job set notify_after=now()+interval '5 minutes' where id=$1",[job.id])
      }
      return true
    }
    const next=await query("select * from genotype_job where state in ('queued','running') order by created_at limit 1")
    if (!next.rowCount) return false
    const job=next.rows[0]
    const authorized=()=>allowed(job.login)
    await query("update genotype_job set state='running' where id=$1",[job.id])
    const dir=path.join(cfg.spool,job.id)
    let state='ready', detail=null
    try {
      if (!await authorized()) throw new Error('Permission revoked')
      await fs.mkdir(cfg.spool,{recursive:true,mode:0o700})
      const spool=await fs.stat(cfg.spool)
      if (!spool.isDirectory() || spool.mode & 0o077) throw new Error('Private 0700 spool required')
      await fs.mkdir(dir,{recursive:true,mode:0o700})
      await execFile('flock',['--exclusive',path.join(dir,'.active'),'true'])
      // only remove intermediate attempts belonging to this locked job
      for (const name of await fs.readdir(dir)) {
        if (/^attempt-[a-zA-Z0-9]+$/.test(name)) await fs.rm(path.join(dir,name),{recursive:true})
      }
      await extract(job,cfg,dir,query,portal,authorized)
    } catch (err) {
      state='failed'
      detail='Extraction failed. Reference job '+job.id+' for details.'
      console.error('Genotype job',job.id,err.message)
      await fs.rm(dir,{recursive:true,force:true})
    }
    await query("update genotype_job set state=$2, detail=$3, expires_at=now()+$4*interval '1 hour' where id=$1",
      [job.id,state,detail,cfg.retentionHours])
    return true
  } finally {
    await query("select pg_advisory_unlock(hashtext('bdportal-genotype-worker'))")
  }
}
module.exports={tick}
