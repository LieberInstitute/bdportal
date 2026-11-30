const {Client} = require('pg')
const axios = require('axios')
const {tick} = require('./worker')
const cfg = require('./config')(process.env.GENOTYPE_CONFIG)
const {setTimeout:sleep} = require('node:timers/promises')

// connection, spool, mail relay and public portal URL are explicitly configured
async function main() {
  if (!cfg || !cfg.portalUrl || !cfg.mailUrl || !process.env.PGDATABASE)
    throw new Error('Configure GENOTYPE_CONFIG, portalUrl, mailUrl and PostgreSQL connection.')
  const client=new Client()
  await client.connect()
  try {
    while (true) {
      const busy=await tick(client,cfg,async job=>{
        const url=cfg.portalUrl.replace(/\/$/,'')+'/#/genotype/'+job.id
        const msg=job.state==='ready' ? 'Your genotype download is ready. Sign in at '+url+
          '\nExpires '+job.expires_at.toISOString() : job.detail
        await axios.post(cfg.mailUrl,{from:'webapps@libd.org',to:job.login+'@libd.org',
          subject:'Genotype request '+job.state,msg},{timeout:15000})
      })
      if (!busy) await sleep(2000)
    }
  } finally { await client.end() }
}
main().catch(err=>{console.error(err.message);process.exitCode=1})
