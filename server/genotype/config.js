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
  if (!['login','explicit'].includes(c.permission) || !/^[a-f0-9]{64}$/.test(c.releaseHash) ||
      !Array.isArray(c.products) || !c.products.length || !c.products.every(p=>products.includes(p)))
    throw new Error('Invalid genotype access mode, release hash, or products')
  return c
}
