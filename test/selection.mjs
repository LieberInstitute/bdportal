// run from the portal root after regenerating public/data/multi_dta.json.gz
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createServer} from 'vite'

const source=process.argv[2] || 'public/data/multi_dta.json.gz'
const raw=JSON.parse(gunzipSync(readFileSync(source)))
const server=await createServer({configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},
  server:{middlewareMode:true,hmr:false,watch:null}})
try {
  const ctx=await server.ssrLoadModule('/src/comp/RDataCtx.jsx')
  const {rowCSV, rowTSV}=await server.ssrLoadModule('/src/comp/gutils.js')
  const {dtFilters:f,dtBrXsel,dtXsel,dtCounts,dtBrOriCounts,subsetCounts}=ctx
  const brains=raw.brains.filter(b=>!b[11])
  const matrix=()=>ctx.changeXType(0,true)
  const rna=()=>ctx.changeXType(1,true)
  const ids=rows=>rows.map(r=>r[1]).sort()
  const sum=counts=>counts.slice(1).reduce((a,b)=>a+b,0)
  const rows=raw.sdata[0]
  assert.ok(rows.every(r=>r.length<=6),'unexpected sample fields')
  assert.ok(raw.brains.every(b=>b.length===13 && (b[12]===null || (typeof b[12]==='number' && b[12]>0 && b[12]<200))),
    'unexpected brains BMI fields')
  const withBmi=brains.filter(b=>b[12]!==null)
  const withoutBmi=brains.filter(b=>b[12]===null)
  assert.ok(withBmi.length>0 && withoutBmi.length>0,'expected both numeric and null BMI values')
  let years=0
  ctx.loadData(structuredClone(raw))
  for (const b of raw.brains) {
    assert.strictEqual(ctx.dtaBrains[b[0]][11], b[12], 'BMI mismatch for Br'+b[1])
  }
  matrix()
  assert.equal(dtBrXsel.size,brains.length)
  for (const [i,samples] of raw.sdata.entries()) {
    const donors=new Set(samples.map(s=>s[0]))
    assert.equal(sum(dtBrOriCounts.dx[i+1]),donors.size)
    for (const [reg] of raw.reg) {
      const expected=new Set(samples.filter(s=>s[3]===reg).map(s=>s[0]))
      assert.equal(ctx.dtXCounts.reg[i+1][reg],expected.size)
    }
  }

  // tissue may be unspecified in the WGS registry
  const wgs=raw.dtypes.indexOf('wgs')
  const aanri=raw.datasets[wgs]?.find(r=>r[1]==='AANRI WGS')
  if (aanri) {
    const samples=raw.sdata[wgs].filter(r=>r[2]===aanri[0])
    assert.equal(samples.length,aanri[4])
    const unknown=raw.reg.find(r=>r[3]===0)
    if (unknown) {
      assert.equal(unknown[1],'Region unrecorded')
      assert.equal(unknown[4+wgs],raw.sdata[wgs].filter(r=>r[3]===unknown[0]).length)
    }
  }

  // bin/range conversions must keep the same donors, including ages 0 and 65
  for (let i=1;i<=4;i++) {
    ctx.clearFilters()
    f.age.add(i)
    ctx.applyFilterSet('age')
    const expected=new Set(brains.filter(b=>[b[6]<0, b[6]>=0 && b[6]<16,
      b[6]>=16 && b[6]<65, b[6]>=65][i-1]).map(b=>b[0]))
    assert.deepEqual(dtBrXsel,expected)
    assert.ok(ctx.switchAgeBinToRange())
    ctx.updateCounts()
    assert.deepEqual(dtBrXsel,expected)
    assert.ok(ctx.switchAgeRangeToBin())
    ctx.updateCounts()
    assert.deepEqual(dtBrXsel,expected)
  }
  ctx.clearFilters()
  const br=brains.find(b=>b[1]<1000)
  if (br) {
    assert.equal(ctx.applyBrList(['Br'+br[1],'Br0'+br[1]]),1)
    assert.equal(ctx.applyBrList(['Br999999']),0)
    const selData=ctx.getBrSelData()
    assert.deepEqual(selData[0],['BrNum','Dx','Race','Sex','Age','PMI','BMI','MoD'])
    assert.equal(selData[1][0],'Br'+String(br[1]).padStart(4,'0'))
    assert.strictEqual(selData[1][6],br[12])
  }
  ctx.clearFilters()
  const brWithBmi=withBmi[0]
  const brWithoutBmi=withoutBmi[0]
  assert.equal(ctx.applyBrList(['Br'+brWithBmi[1],'Br'+brWithoutBmi[1]]),2)
  const bmiExport=ctx.getBrSelData()
  const bmiIdx=bmiExport[0].indexOf('BMI')
  assert.equal(bmiIdx,6)
  const byBr=new Map(bmiExport.slice(1).map(row=>[row[0],row]))
  const rowWithBmi=byBr.get('Br'+String(brWithBmi[1]).padStart(4,'0'))
  const rowWithoutBmi=byBr.get('Br'+String(brWithoutBmi[1]).padStart(4,'0'))
  assert.strictEqual(rowWithBmi[bmiIdx],brWithBmi[12])
  assert.strictEqual(rowWithoutBmi[bmiIdx],null)
  assert.equal(rowCSV(rowWithBmi).split(',')[bmiIdx],String(brWithBmi[12]))
  assert.equal(rowCSV(rowWithoutBmi).split(',')[bmiIdx],'')
  assert.equal(rowTSV(rowWithoutBmi).split('\t')[bmiIdx],'')
  ctx.clearFilters()
  ctx.applyFilterCond('with_gt',true)
  assert.equal(dtBrXsel.size,brains.filter(b=>b[10]).length)
  rna()
  assert.equal(dtXsel[0].length,rows.length)
  assert.equal(sum(dtCounts.proto),rows.length)
  for (const [index] of raw.datasets[0]) {
    ctx.clearFilters()
    f.dset.add(index)
    ctx.applyFilterSet('dset')
    const eligible=rows.filter(r=>r[2]===index)
    assert.deepEqual(ids(dtXsel[0]),ids(eligible))
    const subsets=new Set(eligible.map(r=>r[5]).filter(Boolean))
    if (['VA_PTSD','PTSD_BrainOmics'].includes(raw.datasets[0][index-1][1])) {
      assert.ok(subsets.size>1 && eligible.every(r=>r[5]),'Missing RNA years. Run ./refresh-data.sh')
    }
    if (subsets.size<2) continue
    for (const name of subsets) {
      const expected=eligible.filter(r=>r[5]===name)
      f.subset.clear()
      f.subset.add(name)
      ctx.applyFilterSet('subset')
      assert.deepEqual(ctx.getSelSampleData().samples.sort(),ids(expected))
      assert.equal(subsetCounts.get(name),expected.length)
      assert.equal(sum(dtCounts.proto),expected.length)
      years++
    }
    ctx.applyFilterSet('dset')
    assert.equal(f.subset.size,0)
    assert.equal(dtXsel[0].length,eligible.length)
  }
  ctx.clearFilters()
  f.proto.add(4)
  ctx.applyFilterSet('proto')
  assert.deepEqual(ids(dtXsel[0]),ids(rows.filter(r=>!r[4] || r[4]===4)))
  matrix()
  assert.equal(dtBrXsel.size,brains.length)
  // verify legacy 12-field brains rows without BMI still load cleanly with null BMI
  const legacy=structuredClone(raw)
  legacy.brains=legacy.brains.map(b=>b.slice(0,12))
  ctx.loadData(legacy)
  assert.strictEqual(ctx.dtaBrains[brWithBmi[0]][11],null)
  console.log('Checked',brains.length,'donors ('+withBmi.length+' with BMI),',rows.length,'RNA samples,',years,'year selections.')
} finally {
  await server.close()
}
