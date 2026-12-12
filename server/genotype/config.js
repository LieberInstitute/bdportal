const fs = require('node:fs')
const path = require('node:path')
const { products } = require('./api')
module.exports = function readConfig(file) {
  if (!file) return null
  const c=JSON.parse(fs.readFileSync(file,'utf8'))
  for (const k of ['spool','pipeline','release','genobase','python'])
    if (!path.isAbsolute(c[k])) throw new Error('Expected absolute path for '+k)
  c.spool=fs.realpathSync(c.spool)
  const stat=fs.statSync(c.spool)
  if (!stat.isDirectory() || (stat.mode & 0o077)!==0)
    throw new Error('Configure an existing private genotype spool (0700)')
  c.retentionHours ??= 72
  for (const k of ['maxDonors','retentionHours','maxArchiveBytes','maxStageBytes','minFreeBytes','maxMinutes'])
    if (!Number.isSafeInteger(c[k]) || c[k]<1) throw new Error('Invalid '+k)
  if (!/^[a-f0-9]{64}$/.test(c.releaseHash) ||
      !Array.isArray(c.products) || !c.products.length || !c.products.every(p=>products.includes(p)))
    throw new Error('Invalid genotype release hash or products')
  if (c.intervals !== undefined && (!Array.isArray(c.intervals) || !c.intervals.length ||
      !c.intervals.every(value=>{
        const match=typeof value==='string' && /^chr(?:[1-9]|1[0-9]|2[0-2]|X):([1-9][0-9]*)-([1-9][0-9]*)$/.exec(value)
        return match && Number(match[1])<=Number(match[2])
      }))) throw new Error('Invalid release intervals')
  return c
}
