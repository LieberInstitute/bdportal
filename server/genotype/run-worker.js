const {Client,Pool} = require('pg')
const axios = require('axios')
const {tick} = require('./worker')
const cfg = require('./config')(process.env.GENOTYPE_CONFIG)
const {setTimeout:sleep} = require('node:timers/promises')

// connection, spool, mail relay and public portal URL are explicitly configured
async function main() {
  if (!cfg || !cfg.portalUrl || !cfg.mailUrl || !process.env.PGDATABASE)
    throw new Error('Configure GENOTYPE_CONFIG, portalUrl, mailUrl and PostgreSQL connection.')
  const client=new Client()
  let portal=client
  if (cfg.database) {
    const {DB_SRV:host,DB_USER:user,DB_PASS:password}=process.env
    if (!host || !user || !password || cfg.database.database!==process.env.PGDATABASE)
      throw new Error('Configure primary DB credentials and matching queue database.')
    portal=new Pool({host,user,password,database:require('../config.json').dbname || 'rse',
      port:5432,max:1,connectionTimeoutMillis:10000})
    // do not pass the portal credentials to extraction tools
    for (const key of ['DB_SRV','DB_USER','DB_PASS']) delete process.env[key]
    await portal.query('select login from useracc limit 0')
  }
  await client.connect()
  try {
    while (true) {
      const busy=await tick(client,cfg,async job=>{
        const url=cfg.portalUrl.replace(/\/$/,'')+'/#/genotype/'+job.id
        const msg=job.state==='ready' ? 'Your genotype download is ready. Sign in at '+url+
          '\nExpires '+job.expires_at.toISOString() : job.detail
        await axios.post(cfg.mailUrl,{from:'webapps@libd.org',to:job.login+'@libd.org',
          subject:'Genotype request '+job.state,msg},{timeout:15000})
      },portal)
      if (!busy) await sleep(2000)
    }
  } finally {
    await client.end()
    if (portal!==client) await portal.end()
  }
}
main().catch(err=>{console.error(err.message);process.exitCode=1})
