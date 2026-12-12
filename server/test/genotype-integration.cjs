const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')
const {gzipSync}=require('node:zlib')
const {execFileSync,spawn}=require('node:child_process')
const express=require('express')
const {Client}=require('pg')
const jwt=require('jsonwebtoken')
const {chromium}=require('playwright')
const {routes}=require('../genotype/api')
const {tick}=require('../genotype/worker')

test('matrix and browse submit authenticated jobs to the same release CLI',{timeout:60000},async t=>{
  const root=process.env.GT_TEST_ROOT
  assert.ok(root && process.env.PGHOST===root)
  const db=new Client()
  await db.connect()
  t.after(()=>db.end())
  assert.equal((await db.query('show data_directory')).rows[0].data_directory,path.join(root,'pg'))
  const accountSchema='create table useracc(login varchar(64) primary key); create table userlog(login text,activity text,dtype text,reqtext text,dsets text[])'
  const genotypeSchema=await fs.readFile(path.join(__dirname,'../genotype/schema.sql'),'utf8')
  await db.query(accountSchema)
  await db.query("insert into useracc(login) values ('tester')")
  await db.query(genotypeSchema)
  await db.query("insert into useracc(login) values ('other')")
  assert.deepEqual((await db.query('select level from useracc order by login')).rows,[{level:1},{level:1}])
  await assert.rejects(db.query("update useracc set level=3 where login='tester'"), {code:'23514'})
  const inventoryFixture=`create table subjects(brint int,genotype_id text,genotyped bool default true,dropped bool);
    create table gt_info(geno_id text,brint int,preferred bool,gt_check bool,batch text,
                         call_rate float,arr_type text,arr_ver text);
    alter table subjects add column brnum text generated always as ('Br'||lpad(brint::text,4,'0')) stored;
    create view gt_inventory as select geno_id as "genoID",batch as "array",
      'Br'||lpad(brint::text,4,'0') as "BrNum",case when preferred then 'yes' else 'no' end as preferred from gt_info;
    insert into subjects values (763,'chip0'),(1000,'chip1');
    insert into gt_info values ('chip0',763,true,true,'A',.987,'test','1'),
                               ('chip1',1000,true,null,'A',.994,'test','1')`
  await db.query(inventoryFixture)
  const config={release:path.join(root,'release'),genobase:root,retentionHours:72,
    spool:path.join(root,'private'),pipeline:process.env.GT_PIPELINE,python:process.env.RELEASE_PYTHON,
    products:['vcf','bcf','pgen','typed','idat'],maxDonors:100,scope:'Synthetic DEV pilot',intervals:['chr1:1-10'],maxArchiveBytes:1000000,maxStageBytes:10000000,minFreeBytes:1024,maxMinutes:1,
    releaseHash:crypto.createHash('sha256').update(await fs.readFile(path.join(root,'release/release.json'))).digest('hex')}
  const secret=crypto.randomBytes(32).toString('hex')
  const tok=jwt.sign('tester',secret)
  const app=express()
  app.use(express.json(),express.urlencoded({extended:false}))
  const hasPortalAccess=async login=>(await db.query('select 1 from useracc where login=$1',[login])).rowCount===1
  app.use('/dev/bdportal/api/gtreq',routes({config,secret,hasPortalAccess,query:db.query.bind(db)}))
  app.post('/identity',(req,res)=>res.json({signed_user:req.body.username,token:'synthetic-token'}))
  app.post('/dev/bdportal/api/auth',(_req,res)=>res.json({signed_user:'tester',token:tok}))
  app.post('/dev/bdportal/api/ulog',(_req,res)=>res.send('OK'))
  app.get('/dev/bdportal/api/ruthere',(_req,res)=>res.send('online'))
  let reportDegradation
  const browserDegradation=new Promise(resolve=>{reportDegradation=resolve})
  app.post('/dev/bdportal/api/stdata',async (req,res)=>{
    const response=await fetch(mwBase+'/stdata',{method:'POST',body:new URLSearchParams(req.body)})
    res.status(response.status)
    const disposition=response.headers.get('content-disposition')
    if (disposition) res.set('Content-Disposition',disposition)
    res.end(Buffer.from(await response.arrayBuffer()))
    reportDegradation({status:response.status,query:req.query,body:req.body,disposition})
  })
  const metadata={sex:['Male','Female'],race:['Test'],mod:['Test'],dtypes:['rnaseq','dnam450','dnamwgbs','wgs','scrnaseq','smallrnaseq'],
    dx:[[1,'TEST','Synthetic',1,0,0,0,0,0,0]],reg:[[1,'TEST','Synthetic',1,0,0,0,0,0,0]],
    datasets:[[[1,'Astellas_DG',1,1,1,'']],[],[],[],[],[]],sdata:[[[1,'R123456',1,1,1]],[],[],[],[],[]],
    brains:[[1,763,1,1,1,40,1,1,0,1,0],[2,1000,1,1,2,40,1,1,0,1,0]]}
  app.get('/dev/bdportal/data/multi_dta.json.gz',(_req,res)=>res.end(gzipSync(JSON.stringify(metadata))))
  app.use('/dev/bdportal',express.static(path.join(root,'web')))
  const srv=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
  t.after(()=>new Promise(r=>srv.close(r)))
  const base='http://127.0.0.1:'+srv.address().port+'/dev/bdportal/'
  const post=(route,data)=>fetch(base+'api/gtreq'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const spec={requestKey:crypto.randomUUID(),tok,brnums:['Br763','Br1000','Br9998'],products:config.products,
    mafPopulation:'source',mafMin:.01,combinedR2Min:.8,allowGuarded:false}
  assert.equal((await post('',{...spec,tok:'invalid'})).status,403)
  assert.equal((await post('',spec)).status,403)
  assert.equal((await post('/options',{tok})).status,403)
  await db.query("update useracc set level=2 where login='tester'")
  config.maxDonors=1
  assert.equal((await post('',spec)).status,400)
  config.maxDonors=100
  for (const patch of [{mafMin:'.1'},{combinedR2Min:.29},{products:['x']},{brnums:[]},{mafPopulation:'batch'}])
    assert.equal((await post('',{...spec,...patch})).status,400)
  const options=await (await post('/options',{tok})).json()
  assert.equal(options.scope,'Synthetic DEV pilot')
  assert.deepEqual(options.intervals,config.intervals)
  assert.equal(options.release,config.releaseHash)
  assert.equal((await post('',{...spec,release:'stale'})).status,409)
  const [first,retry]=await Promise.all([post('',spec),post('',spec)])
  assert.equal(first.status,202)
  const id=(await first.json()).id
  assert.equal((await retry.json()).id,id)
  assert.equal((await post('',{...spec,mafMin:.4})).status,409)
  assert.equal((await db.query('select * from userlog')).rowCount,1)
  const messages=[]
  const notify=async job=>messages.push(job.id)
  // abandoned running job is picked up after a worker restart
  await db.query("update genotype_job set state='running' where id=$1",[id])
  await tick(db,config,notify)
  const status=async()=> (await post('/'+id+'/status',{tok})).json()
  assert.equal((await status()).state,'ready')
  const fetched=await post('/'+id+'/download',{tok})
  assert.equal(fetched.status,200)
  const archive=path.join(root,'result.tar')
  await fs.writeFile(archive,Buffer.from(await fetched.arrayBuffer()))
  const unpack=name=>execFileSync('tar',['-xOf',archive,'./'+name])
  const manifest=JSON.parse(unpack('manifest.json'))
  assert.deepEqual(manifest.intervals,config.intervals)
  assert.equal(manifest.scope,config.scope)
  assert.equal(manifest.products.vcf.omitted.Br9998,'unresolved identity')
  assert.equal(manifest.products.vcf.donors[0].callRate,.987)
  assert.equal(manifest.products.typed.donors.length,2)
  assert.equal(manifest.products.idat.donors.length,1)
  assert.match(manifest.products.idat.omitted.Br1000,/incomplete/)
  assert.equal(unpack('idat/idat_synthetic/chip0_Red.idat').toString(),'chip0_Red.idat')
  for (const ext of ['vcf.gz','bcf','pgen']) assert.ok(unpack('genotypes.'+ext).length)
  await tick(db,config,async()=>{throw new Error('synthetic mail failure')})
  assert.equal((await db.query('select notified from genotype_job')).rows[0].notified,false)
  await db.query('update genotype_job set notify_after=now()')
  await tick(db,config,notify)
  assert.deepEqual(messages,[id])
  await db.query("update useracc set level=1 where login='tester'")
  assert.equal((await post('/'+id+'/download',{tok})).status,403)
  await db.query("update useracc set level=2")
  assert.equal((await post('/'+id+'/download',{tok:jwt.sign('other',secret)})).status,404)
  await db.query("update genotype_job set expires_at=now()-interval '1 second'")
  assert.equal((await post('/'+id+'/download',{tok})).status,410)
  await tick(db,config,notify)
  await assert.rejects(fs.access(path.join(config.spool,id)))
  // an equal-size selection can change identity; never return a mismatched preferred assay
  await db.query("update subjects set genotype_id='old-array' where brint=1000")
  const typedRequest={tok,requestKey:crypto.randomUUID(),brnums:['Br763','Br1000'],products:['typed']}
  const typed=await post('',typedRequest)
  assert.equal(typed.status,202)
  const typedId=(await typed.json()).id
  await tick(db,config,notify)
  const typedManifest=JSON.parse(execFileSync('tar',['-xOf',path.join(config.spool,typedId,'download.tar'),'./manifest.json']))
  assert.deepEqual(typedManifest.products.typed.donors.map(d=>d.assay),['chip0'])
  assert.match(typedManifest.products.typed.omitted.Br1000,/inconsistent/)
  await tick(db,config,notify)
  await db.query("update subjects set genotype_id='chip1' where brint=1000")
  const failedId=(await (await post('',{...spec,requestKey:crypto.randomUUID()})).json()).id
  await db.query("update useracc set level=1 where login='tester'")
  await tick(db,config,notify)
  assert.equal((await db.query('select state from genotype_job where id=$1',[failedId])).rows[0].state,'failed')
  await assert.rejects(fs.access(path.join(config.spool,failedId,'download.tar')))
  await tick(db,config,notify)
  await db.query("update useracc set level=2 where login='tester'")
  // revoke access while the worker is extracting, after its first level check
  const revokedId=(await (await post('',{...spec,requestKey:crypto.randomUUID()})).json()).id
  const duringExtraction={async query(sql, values) {
    if (sql.includes('from subjects s'))
      await db.query("update useracc set level=1 where login='tester'")
    return db.query(sql,values)
  }}
  await tick(duringExtraction,config,notify)
  assert.equal((await db.query('select state from genotype_job where id=$1',[revokedId])).rows[0].state,'failed')
  await assert.rejects(fs.access(path.join(config.spool,revokedId,'download.tar')))
  await tick(db,config,notify)
  await db.query("update useracc set level=2 where login='tester'")
  // boot the actual middleware with an independent pilot queue and access list
  const pilotDatabase='bdportal_genotype_test'
  await db.query('create database bdportal_genotype_test')
  const pilotDb=new Client({database:pilotDatabase})
  await pilotDb.connect()
  t.after(()=>pilotDb.end())
  await pilotDb.query(accountSchema)
  await pilotDb.query(genotypeSchema)
  await pilotDb.query(inventoryFixture)
  await pilotDb.query("insert into useracc(login) values ('tester')")
  const stageDir=path.join(root,'rstaging')
  const h5Dir=path.join(root,'h5base')
  const stage='r123abc'
  const expressionFile=stage+'/Selection.rda'
  const plotFile=stage+'/agePlot_n1.json.gz'
  const degradationFile='degradation/Astellas_DG.degradation.rda'
  await fs.mkdir(path.join(stageDir,stage),{recursive:true})
  await fs.mkdir(path.join(h5Dir,'degradation'),{recursive:true})
  await fs.writeFile(path.join(stageDir,expressionFile),'synthetic RSE')
  await fs.writeFile(path.join(stageDir,plotFile),gzipSync('{"data":[]}'))
  await fs.writeFile(path.join(stageDir,stage,'other.json'),'{}')
  await fs.writeFile(path.join(h5Dir,degradationFile),'synthetic degradation matrix')
  await fs.symlink(path.join(h5Dir,degradationFile),path.join(stageDir,stage,'Alias.rda'))
  await db.query(`create table ann_dsets(id int, name text);
    create table genes(id int, gene_id text, name text, type text, ann_dset_id int);
    insert into ann_dsets values(1,'Gencode25.core');
    insert into genes values(1,'gene1','Test.1','test',1),(2,'gene2','EMPTY','test',1);
    create function save_rse(varchar,varchar[],integer,varchar[],varchar,varchar,varchar)
    returns text language plpgsql as $$
    begin
      if $4[1]='EMPTY' then
        raise exception 'R interpreter expression evaluation error' using detail='Error: No gene features match the gene list (EMPTY)';
      end if;
      return '${expressionFile}';
    end $$`)
  const configFile=path.join(root,'genotype-test.json')
  await fs.writeFile(configFile,JSON.stringify({...config,database:{database:pilotDatabase}}))
  const mw=spawn(process.execPath,[path.join(__dirname,'../server.js')],{cwd:root,
    env:{...process.env,BDPORTAL_BIND_HOST:'127.0.0.1',DEV_PORT:'0',DB_SRV:root,
      DB_USER:process.env.PGUSER,AUTH_URL:new URL('/identity',base).href,
      R_FILE_STAGING:stageDir,BDPORTAL_H5BASE:h5Dir,
      JWTSHH:secret,GENOTYPE_CONFIG:configFile},
    stdio:['ignore','pipe','pipe']})
  t.after(()=>mw.kill())
  const port=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Middleware startup timed out')),5000)
    mw.once('exit',()=>{clearTimeout(timer);reject(new Error('Middleware exited'))})
    mw.stdout.on('data',chunk=>{
      const match=chunk.toString().match(/listening on port (\d+)/)
      if (match) {clearTimeout(timer);resolve(match[1])}
    })
  })
  const mwBase='http://127.0.0.1:'+port
  assert.equal(await (await fetch(mwBase+'/ruthere')).text(),'online')
  const mwToken=tok
  const mwPost=(route,data)=>fetch(mwBase+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const realPost=(route,data)=>mwPost('/gtreq'+route,data)
  // mirror the DEV split: only the pilot useracc has a level column
  await db.query('alter table useracc drop column level')
  assert.equal((await realPost('/options',{tok:mwToken})).status,403)
  await pilotDb.query("update useracc set level=2 where login='tester'")
  assert.equal((await realPost('/options',{tok:mwToken})).status,200)
  assert.equal((await mwPost('/auth',{username:'TESTER@libd.org',password:'test'})).status,200)
  await pilotDb.query("insert into useracc(login, level) values ('pilot-only',2)")
  assert.equal((await mwPost('/auth',{username:'pilot-only',password:'test'})).status,403)

  const authCheck={username:'TESTER@libd.org',token:mwToken}
  const exportSpec={tok:mwToken,fname:'Selection.rda',feature:'g',filetype:'rda',dtype:'counts',samples:['R123456']}
  const stagedGet=file=>fetch(mwBase+'/rstaging/'+file.replace('/','|'))
  const filePost=(route,file,tok=mwToken)=>fetch(mwBase+route,{method:'POST',body:new URLSearchParams({file,tok})})
  assert.equal(await (await mwPost('/authck',authCheck)).text(),'tester')
  assert.equal((await mwPost('/authck',{...authCheck,username:'other'})).status,403)
  assert.equal((await mwPost('/pgdb/adl',exportSpec)).status,200)
  assert.equal((await mwPost('/pgdb/adl',{...exportSpec,tok:''})).status,403)
  for (const invalid of [{samples:[]},{samples:['R1','R1']},{genes:'A,,B'},{fname:'../test.rda'},
    {feature:'t',dtype:'counts'},{feature:'m',dtype:'meta'}])
    assert.equal((await mwPost('/pgdb/adl',{...exportSpec,...invalid})).status,400)
  assert.equal((await mwPost('/pgdb/plotdl',{samples:['R1'],genes:'A,B',plotType:'box-region'})).status,400)
  const error=await mwPost('/pgdb/adl',{...exportSpec,genes:'EMPTY'})
  assert.equal(error.status,422)
  assert.equal((await error.json()).message,'No gene features match the gene list (EMPTY)')
  assert.equal((await mwPost('/ulog',{user:'other',action:'explore'})).status,403)
  assert.equal((await mwPost('/ulog',{tok,user:'other',action:'explore',reqtext:'synthetic-log'})).status,200)
  assert.equal((await db.query("select login from userlog where reqtext='synthetic-log'")).rows[0].login,'tester')
  assert.equal((await stagedGet(expressionFile)).status,403)
  assert.equal((await stagedGet(stage+'/other.json')).status,403)
  const plot=await stagedGet(plotFile)
  assert.equal(plot.status,200)
  assert.deepEqual(Buffer.from(await plot.arrayBuffer()),gzipSync('{"data":[]}'))
  assert.equal((await stagedGet(stage+'/boxPlot_n1.json.gz')).status,404)
  assert.equal((await filePost('/rstaging',expressionFile,'')).status,403)
  assert.equal((await filePost('/rstaging',stage+'/Alias.rda')).status,403)
  assert.equal((await filePost('/rstaging',stage+'/Missing.rda')).status,404)
  const expressionDownload=await filePost('/rstaging',expressionFile)
  assert.equal(expressionDownload.status,200)
  assert.match(expressionDownload.headers.get('Content-Disposition'),/attachment.*Selection\.rda/)
  assert.equal(await expressionDownload.text(),'synthetic RSE')
  assert.equal((await filePost('/stdata',degradationFile,'')).status,403)
  assert.equal((await filePost('/stdata','h5_rse_gene/se.rds')).status,403)
  assert.equal(await (await filePost('/stdata',degradationFile)).text(),'synthetic degradation matrix')

  // a still-valid signed token no longer permits exports after primary removal
  await db.query("delete from useracc where login='tester'")
  assert.equal((await mwPost('/authck',authCheck)).status,403)
  assert.equal((await mwPost('/pgdb/adl',exportSpec)).status,403)
  assert.equal((await filePost('/rstaging',expressionFile)).status,403)
  assert.equal((await filePost('/stdata',degradationFile)).status,403)
  assert.equal((await realPost('/options',{tok:mwToken})).status,403)
  assert.equal((await realPost('',{...spec,tok:mwToken,requestKey:crypto.randomUUID()})).status,403)
  assert.equal((await pilotDb.query('select * from userlog')).rowCount,0)
  assert.equal((await stagedGet(plotFile)).status,200)
  await db.query("insert into useracc(login) values ('tester')")

  const splitConfig={...config,database:{database:pilotDatabase}}
  await assert.rejects(tick(pilotDb,splitConfig,notify),/Separate primary/)
  // the worker independently checks the main account before and after extraction
  for (const when of ['queued','running']) {
    const accepted=await realPost('',{...spec,tok:mwToken,requestKey:crypto.randomUUID()})
    assert.equal(accepted.status,202)
    const {id}=await accepted.json()
    const remove=()=>db.query("delete from useracc where login='tester'")
    if (when==='queued') await remove()
    const pilot={async query(sql,args) {
      if (sql.includes('from subjects s')) await remove()
      return pilotDb.query(sql,args)
    }}
    await tick(pilot,splitConfig,notify,db)
    assert.equal((await pilotDb.query('select state from genotype_job where id=$1',[id])).rows[0].state,'failed')
    await assert.rejects(fs.access(path.join(config.spool,id,'download.tar')))
    await tick(pilotDb,splitConfig,notify,db)
    assert.ok(!messages.includes(id))
    await db.query("insert into useracc(login) values ('tester')")
  }
  const real=await realPost('',{...spec,tok:mwToken,requestKey:crypto.randomUUID()})
  assert.equal(real.status,202)
  const realId=(await real.json()).id
  assert.equal((await db.query('select id from genotype_job where id=$1',[realId])).rowCount,0)
  assert.equal((await pilotDb.query('select * from userlog')).rowCount,3)
  await db.query("update subjects set dropped=true where brint=1000")
  await tick(pilotDb,splitConfig,notify,db)
  const liveManifest=JSON.parse(execFileSync('tar',['-xOf',path.join(config.spool,realId,'download.tar'),'./manifest.json']))
  assert.match(liveManifest.products.vcf.omitted.Br1000,/inconsistent/)
  assert.deepEqual(liveManifest.products.vcf.donors.map(d=>d.assay),['chip0'])
  await db.query("update subjects set dropped=false where brint=1000")
  assert.equal((await (await realPost('/'+realId+'/status',{tok:mwToken})).json()).state,'ready')
  await db.query("delete from useracc where login='tester'")
  for (const action of ['status','download'])
    assert.equal((await realPost('/'+realId+'/'+action,{tok:mwToken})).status,403)
  assert.equal((await pilotDb.query("select level from useracc where login='tester'")).rows[0].level,2)
  await tick(pilotDb,splitConfig,notify,db)
  assert.ok(!messages.includes(realId))
  // a snapshot can still say preferred after the current mapping has changed
  await db.query("insert into useracc(login) values ('tester')")
  for (const change of ["preferred=false","batch='different'","brint=9999"]) {
    await db.query("update gt_info set "+change+" where geno_id='chip1'")
    const accepted=await realPost('',{...spec,tok:mwToken,requestKey:crypto.randomUUID()})
    assert.equal(accepted.status,202)
    const {id}=await accepted.json()
    await tick(pilotDb,splitConfig,notify,db)
    const report=JSON.parse(execFileSync('tar',['-xOf',path.join(config.spool,id,'download.tar'),'./manifest.json']))
    assert.deepEqual(report.products.vcf.donors.map(d=>d.assay),['chip0'])
    assert.match(report.products.vcf.omitted.Br1000,/inconsistent/)
    await tick(pilotDb,splitConfig,notify,db)
    await db.query("update gt_info set preferred=true,batch='A',brint=1000 where geno_id='chip1'")
  }
  await db.query("delete from useracc where login='tester'")
  await db.query('alter table useracc add column level smallint not null default 1 check (level in (1,2))')
  await db.query("insert into useracc(login) values ('tester')")
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror',err=>console.error('browser:',err.message))
  async function login(target) {
    await target.getByRole('button',{name:'Login',exact:true}).click()
    await target.locator('[name=username]').fill('tester')
    await target.locator('[name=password]').fill('test')
    await target.locator('button[type=submit]').click()
  }

  // matrix and browse both explain a level-1 user's disabled genotype control
  const limited=await browser.newPage({viewport:{width:390,height:844}})
  limited.setDefaultTimeout(5000)
  await limited.goto(base+'#/brsel/matrix')
  await limited.locator('#sex .lg-item').first().click()
  if (await limited.locator('#sex .lg-apply').isVisible()) await limited.locator('#sex .lg-apply').click()
  await limited.route('**/gtreq/options',route=>route.fulfill({status:503,body:'temporary error'}),{times:1})
  await login(limited)
  await limited.getByText('Could not check genotype access.').waitFor()
  await limited.getByRole('button',{name:'Retry genotype check'}).click()
  await limited.getByText('Genotype access required.').waitFor()
  assert.equal(await limited.getByRole('button',{name:'Request Genotypes'}).isDisabled(),true)
  await limited.getByRole('button',{name:'Browse Set'}).click()
  await limited.waitForURL(/#\/?brsel\/browse$/)
  await limited.getByRole('region',{name:'Selected subjects'}).waitFor()
  await limited.getByText('Genotype access required.').waitFor()
  assert.equal(await limited.getByRole('button',{name:'Request Genotypes'}).isDisabled(),true)
  await db.query("update useracc set level=2 where login='tester'")

  await page.goto(base+'#/brsel/matrix')
  await login(page)
  config.maxDonors=1
  await page.locator('#dx .lg-item').first().click()
  if (await page.locator('#dx .lg-apply').isVisible()) await page.locator('#dx .lg-apply').click()
  await page.getByRole('button',{name:'Request Genotypes'}).waitFor()
  await page.waitForFunction(()=>!document.querySelector('#btnGtReq').disabled)
  await page.route('**/gtreq/options',route=>route.fulfill({status:503,body:'temporary error'}),{times:1})
  await page.getByRole('button',{name:'Request Genotypes'}).click()
  await page.getByRole('button',{name:'Retry access check'}).click()
  await page.getByText('This selection exceeds the genotype request limit of 1 donor.').waitFor()
  assert.equal(await page.getByRole('button',{name:'Request',exact:true}).isDisabled(),true)
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  config.maxDonors=100
  await page.getByRole('button',{name:'Clear',exact:true}).click()
  await page.locator('#sex .lg-item').first().click()
  if (await page.locator('#sex .lg-apply').isVisible()) await page.locator('#sex .lg-apply').click()
  async function submitDialog(selected) {
    await page.getByRole('button',{name:'Request Genotypes'}).click()
    await page.getByText('Synthetic DEV pilot',{exact:true}).waitFor()
    const coverage=page.getByText('View covered intervals')
    await coverage.click()
    await page.getByText('chr1:1-10',{exact:true}).waitFor()
    await coverage.click()
    const pop=page.getByLabel('Measure MAF in')
    assert.equal(await pop.inputValue(),'source')
    await page.getByText('1% MAF = 0.01',{exact:true}).waitFor()
    if (selected) {
      await pop.selectOption('selected')
      await page.getByLabel('Minimum MAF (%)').fill('0')
      await page.getByText('Optional MAF filter off',{exact:true}).waitFor()
      await page.getByLabel('Minimum MAF (%)').fill('37.5')
      await page.getByText('37.5% MAF = 0.375',{exact:true}).waitFor()
    }
    await page.getByRole('button',{name:'Request',exact:true}).click()
    const link=page.getByRole('link',{name:/View job/})
    await link.waitFor()
    const jobId=(await link.getAttribute('href')).split('/').pop()
    await page.getByRole('button',{name:'Close',exact:true}).click()
    return jobId
  }
  const matrix=await submitDialog(false)
  await page.getByRole('button',{name:'Browse Set'}).click()
  const browse=await submitDialog(true)
  assert.notEqual(matrix,browse)
  for (const [jobId,want] of [[matrix,[1,2,3,5,6,7]],[browse,[2,3,5,6,7]]]) {
    for (let i=0;i<4;i++) {
      const job=await db.query('select state from genotype_job where id=$1',[jobId])
      if (job.rows[0].state==='ready') break
      await tick(db,config,notify)
    }
    const file=path.join(config.spool,jobId,'download.tar')
    const vcf=execFileSync('tar',['-xOf',file,'./genotypes.vcf.gz'])
    const keys=execFileSync('bcftools',['query','-f','%POS\n'],{input:vcf,encoding:'utf8'})
    assert.deepEqual(keys.trim().split('\n').map(Number),want)
  }
  await page.goto(base+'#/brsel/matrix')
  await page.getByRole('button',{name:'Clear',exact:true}).click()
  await page.locator('#sex .lg-item').last().click()
  if (await page.locator('#sex .lg-apply').isVisible()) await page.locator('#sex .lg-apply').click()
  const changed=await submitDialog(false)
  const sets=await db.query('select id,spec from genotype_job where id=any($1::uuid[])',[[matrix,changed]])
  const firstSet=sets.rows.find(row=>row.id===matrix).spec.brnums
  const secondSet=sets.rows.find(row=>row.id===changed).spec.brnums
  assert.equal(firstSet.length,secondSet.length)
  assert.notDeepEqual(firstSet,secondSet)
  assert.deepEqual(firstSet,['Br0763'])
  assert.deepEqual(secondSet,['Br1000'])

  // a level change after the button check still applies when the dialog opens
  await db.query("update useracc set level=1 where login='tester'")
  await page.getByRole('button',{name:'Request Genotypes'}).click()
  await page.getByText('Your account needs genotype access to make requests.').waitFor()
  assert.equal(await page.getByRole('button',{name:'Request',exact:true}).isDisabled(),true)
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  assert.equal(await page.getByRole('button',{name:'Request Genotypes'}).isDisabled(),true)
  await db.query("update useracc set level=2 where login='tester'")
  await page.goto(base+'#/genotype/'+browse)
  await page.getByRole('button',{name:'Download archive'}).waitFor()

  // emulate opening the notification URL from a browser without a portal session
  const emailed=await browser.newPage()
  emailed.setDefaultTimeout(5000)
  await emailed.goto(base+'#/genotype/'+browse)
  await emailed.getByText('Sign in to access your request.').waitFor()
  await login(emailed)
  const [download]=await Promise.all([
    emailed.waitForEvent('download'),
    emailed.getByRole('button',{name:'Download archive'}).click()
  ])
  assert.equal(download.suggestedFilename(),'genotypes-'+browse+'.tar')
  assert.equal(await download.failure(),null)

  const rna=await browser.newPage()
  rna.setDefaultTimeout(5000)
  await rna.goto(base+'#/rna/sel')
  await rna.locator('#dset .lg-item').first().click()
  const degradation=rna.getByRole('button',{name:'Degradation data'})
  await degradation.waitFor()
  assert.equal(await degradation.isDisabled(),true)
  await login(rna)
  await degradation.click()
  const receipt=await browserDegradation
  assert.equal(receipt.status,200)
  assert.deepEqual(receipt.query,{})
  assert.equal(receipt.body.tok,tok)
  assert.equal(receipt.body.file,degradationFile)
  assert.match(receipt.disposition,/attachment.*Astellas_DG\.degradation\.rda/)

  // use the actual Express handlers with the isolated expression fixtures
  const submissions=[]
  const downloads=[]
  await rna.context().route('**/api/pgdb/**',async route=>{
    const target=new URL(route.request().url()).pathname.split('/api')[1]
    const body=route.request().postDataJSON()
    if (target==='/pgdb/adl') submissions.push(body)
    const response=await mwPost(target,body)
    await route.fulfill({status:response.status,json:await response.json()})
  })
  await rna.context().route('**/api/rstaging',async route=>{
    const form=new URLSearchParams(route.request().postData())
    const download=await filePost('/rstaging',form.get('file'),form.get('tok'))
    downloads.push([download.status,form.get('file'),new URL(route.request().url()).search])
    await route.fulfill({status:download.status,body:await download.text()})
  })
  await rna.locator('#dset .lg-apply').click()
  await rna.locator('#dx .lg-item').first().click()
  await rna.locator('#dx .lg-apply').click()
  await rna.getByRole('button',{name:'Export',exact:true}).click()
  const genes=rna.locator('#download-genes')
  const exportGene=rna.getByRole('button',{name:'Download Gene',exact:true})
  for (const input of ['NOTFOUND','test.1,NOTFOUND',',,']) {
    await genes.fill(input)
    await exportGene.click()
    await rna.locator('.rna-download [role=alert]').waitFor()
    assert.equal(submissions.length,0)
    assert.equal(await exportGene.isEnabled(),true)
  }
  await genes.fill('EMPTY')
  await exportGene.click()
  await rna.getByText('No gene features match the gene list (EMPTY)').waitFor()
  await genes.fill('TEST.1,test.1')
  await rna.getByLabel('Values',{exact:true}).selectOption('counts')
  assert.ok(await rna.getByRole('button',{name:'Download Transcript'}).isDisabled())
  await exportGene.click()
  await rna.getByText('Get again',{exact:true}).waitFor()
  assert.equal(submissions.length,2)
  assert.equal(submissions[1].genes,'Test.1')
  assert.equal(submissions[1].dtype,'counts')
  assert.deepEqual(submissions[1].samples,['R123456'])
  await rna.getByText('Get again',{exact:true}).click()
  for (let tries=0;tries<50 && downloads.length<2;tries++) await new Promise(r=>setTimeout(r,50))
  assert.deepEqual(downloads,[[200,expressionFile,''],[200,expressionFile,'']])
})
