const { randomUUID } = require('node:crypto')
const path = require('node:path')
const express = require('express')
const jwt = require('jsonwebtoken')

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const products = ['vcf','bcf','pgen','typed','idat']
function reject(status, message) {
  throw Object.assign(new Error(message), { status })
}

function specification(body, config) {
  const {brnums, mafPopulation, mafMin, combinedR2Min, allowGuarded, requestKey} = body
  if (!Array.isArray(brnums) || !brnums.length ||
      !brnums.every(br => typeof br === 'string' && /^Br[0-9]{3,4}$/.test(br)))
    reject(400, 'Invalid donor list.')
  if (brnums.length > config.maxDonors)
    reject(400, `This selection exceeds the genotype request limit of ${config.maxDonors} ${config.maxDonors === 1 ? 'donor' : 'donors'}.`)
  if (typeof requestKey!=='string' || !uuid.test(requestKey) || !Array.isArray(body.products) || !body.products.length ||
      !body.products.every(p => products.includes(p) && config.products.includes(p)))
    reject(400, 'Invalid request key or unavailable product.')
  if (body.release !== undefined && body.release !== config.releaseHash)
    reject(409,'The genotype release changed. Reopen the request to review current coverage.')
  const imputed=body.products.some(p=>['vcf','bcf','pgen'].includes(p))
  if (imputed && (!['source','selected'].includes(mafPopulation) || !Number.isFinite(mafMin) ||
      mafMin < 0 || mafMin > .5 || !Number.isFinite(combinedR2Min) ||
      combinedR2Min < .3 || combinedR2Min > 1 || typeof allowGuarded !== 'boolean'))
    reject(400, 'Invalid MAF population, MAF threshold, R2 threshold, or guard choice.')
  if (!imputed && [mafPopulation,mafMin,combinedR2Min,allowGuarded].some(v=>v !== undefined))
    reject(400,'Imputation filters apply only to imputed products.')
  return { brnums: [...new Set(brnums.map(br => 'Br'+br.slice(2).padStart(4,'0')))].sort(),
    products: [...new Set(body.products)].sort(), mafPopulation, mafMin, combinedR2Min,
    allowGuarded, release: config.releaseHash }
}

async function permitted(query, login) {
  return (await query('select 1 from useracc where login=$1 and level=2',[login])).rowCount === 1
}

function routes({query, config, secret, hasPortalAccess}) {
  const router = express.Router()
  router.use(async (req,res,next) => {
    try {
      req.login = jwt.verify(req.body?.tok,secret)
      if (typeof req.login !== 'string' || !req.login) throw new Error()
    } catch { return res.status(403).json({message:'Portal login required.'}) }
    try {
      if (!config) reject(503, 'Genotype release is not configured.')
      if (!await hasPortalAccess(req.login)) reject(403, 'This account does not have access to the portal.')
      if (!await permitted(query,req.login)) reject(403,'Genotype download permission required.')
      next()
    } catch (e) { next(e) }
  })
  router.post('/options', (_req,res) => {
    res.set('Cache-Control','private, no-store')
    const {products,scope,intervals,maxDonors,releaseHash:release}=config
    res.json({products,scope,intervals,maxDonors,release})
  })
  router.post('/',async (req,res,next) => {
    try {
      const spec = specification(req.body,config)
      // job and access record commit together; concurrent retries log only once
      const inserted = await query(`with j as (
        insert into genotype_job(id,login,request_key,spec) values($1,$2,$3,$4)
        on conflict(login,request_key) do nothing returning id,login,spec
      ), audit as (
        insert into userlog(login,activity,dtype,reqtext)
        select login,'req_geno','genotype',jsonb_build_object('job',id,'request',spec)::text from j
      ) select id from j`,[randomUUID(),req.login,req.body.requestKey,spec])
      let id = inserted.rows[0]?.id
      if (!id) {
        const existing = await query('select id,spec=$3::jsonb as matches from genotype_job where login=$1 and request_key=$2',
          [req.login,req.body.requestKey,spec])
        if (!existing.rows[0]?.matches) reject(409,'Request key already used for different settings.')
        id=existing.rows[0].id
      }
      res.status(202).json({id})
    } catch (e) { next(e) }
  })
  router.post('/:id/:action',async (req,res,next) => {
    try {
      const {id,action}=req.params
      if (!uuid.test(id) || !['status','download'].includes(action)) reject(404,'Unknown request.')
      const result=await query(`select state,detail,expires_at <= now() as expired from genotype_job
        where login=$1 and id=$2`,[req.login,id])
      const job=result.rows[0]
      if (!job) reject(404,'Unknown request.')
      if (job.expired || job.state === 'expired') reject(410,'Request expired.')
      if (action === 'status') return res.json({id,state:job.state,message:job.detail})
      if (job.state !== 'ready') reject(409,'Download is not ready.')
      res.set('Cache-Control','private, no-store')
      res.download(path.join(config.spool,id,'download.tar'), 'genotypes-'+id+'.tar')
    } catch (e) { next(e) }
  })
  router.use((e,req,res,next) => {
    if (res.headersSent) return next(e)
    if (!e.status) console.error('genotype request failed:',e.message)
    res.status(e.status || 500).json({message:e.status ? e.message : 'Genotype request failed.'})
  })
  return router
}
module.exports={routes,permitted,products}
