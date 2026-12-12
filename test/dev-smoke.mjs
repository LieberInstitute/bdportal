// run on srv16 after a DEV deploy. a fresh plot tests PL/R and middleware file access together
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'

const base = 'https://db.libd.net/dev/bdportal/'
async function request(path, body, status = 200) {
  const response = await fetch(base + path, {
    signal: AbortSignal.timeout(90000),
    ...(body && { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) })
  })
  assert.equal(response.status, status, path+' returned '+response.status+', expected '+status)
  return response
}

assert.equal(await (await request('api/ruthere')).text(), 'online')
assert.equal(await (await request('api/pgplrinit')).text(), 'pl/r')
const file = 'data/multi_dta.json.gz'
const current = await readFile('public/'+file)
assert.ok(current.equals(Buffer.from(await (await request(file)).arrayBuffer())), 'Refresh and deploy the current bundle')
const data = JSON.parse(gunzipSync(current))
const rna = data.sdata[data.dtypes.indexOf('rnaseq')]
const samples = rna.filter(row=>row[5]==='VA_PTSD-year2').slice(0,5).map(row=>row[1])
assert.equal(samples.length,5)

for (const route of ['authck','gtreq/options','pgdb/adl','rstaging','stdata']) {
  await (await request('api/'+route,{},403)).arrayBuffer()
}
const result = await (await request('api/pgdb/plotdl',{samples, genes:'BDNF', plotType:'age'})).json()
const plot = result[1]?.[0]
assert.match(plot, /^r[0-9a-f]+\/agePlot_n5\.json\.gz$/)
const payload = Buffer.from(await (await request('api/rstaging/'+plot.replace('/','|'))).arrayBuffer())
const figure = JSON.parse(payload[0]===0x1f ? gunzipSync(payload) : payload)
const markers = figure.data.filter(trace=>trace.mode==='markers')
assert.equal(markers.reduce((n,trace)=>n+trace.y.length,0), samples.length)
console.log('DEV metadata, membership gates and plot markers passed')
console.log('dev_plot|'+plot)
