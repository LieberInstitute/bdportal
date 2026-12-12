import { useEffect, useRef, useState } from 'preact/hooks'
import { DlgModal } from './DlgModal'
import { MW_SERVER } from '../appcfg'
import './DlgReqGeno.css'

const choices = [['vcf','Imputed VCF'], ['bcf','Imputed BCF'], ['pgen','Dosage PGEN'],
  ['typed','Typed VCFs'], ['idat','Raw IDAT pairs']]

export async function getGenotypeOptions(token, signal) {
  const response = await fetch(`${MW_SERVER}/gtreq/options`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({tok:token}), signal
  })
  if (response.status === 403) return null
  if (!response.ok) throw new Error('Could not check genotype access.')
  const options = await response.json()
  if (!Array.isArray(options?.products)) throw new Error('Could not check genotype access.')
  return options
}

export function DlgReqGeno({isOpen,toggle,getDonors,submit,email,token,onAccessDenied}) {
  const [population,setPopulation]=useState('source')
  const [percent,setPercent]=useState('1')
  const [r2,setR2]=useState('0.8')
  const [guard,setGuard]=useState(false)
  const [products,setProducts]=useState(['vcf'])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [job,setJob]=useState('')
  const [options,setOptions]=useState(null)
  const [optionsFailed,setOptionsFailed]=useState(false)
  const [optionsRetry,setOptionsRetry]=useState(0)
  const attempt=useRef(null)
  const imputed=products.some(p=>['vcf','bcf','pgen'].includes(p))
  const donors=isOpen ? getDonors() : []
  const maxDonors=options?.maxDonors
  const exceedsLimit=donors.length > maxDonors

  useEffect(()=>{
    setOptions(null)
    if (!isOpen) return
    const controller=new AbortController()
    setJob('')
    setError('')
    setOptionsFailed(false)
    getGenotypeOptions(token,controller.signal).then(result=>{
      if (controller.signal.aborted) return
      if (!result) {
        setError('Your account needs genotype access to make requests.')
        onAccessDenied()
        return
      }
      setOptions(result)
      setProducts(current=>{
        const supported=current.filter(product=>result.products.includes(product))
        return supported.length ? supported : result.products.slice(0,1)
      })
    }).catch(()=>{
      if (controller.signal.aborted) return
      setError('Could not check genotype access.')
      setOptionsFailed(true)
    })
    return ()=>controller.abort()
  },[isOpen,token,onAccessDenied,optionsRetry])

  async function request() {
    if (busy || !options || !products.length || !donors.length || exceedsLimit || job) return false
    const spec={brnums:donors.slice().sort(), products:products.slice().sort(), release:options.release}
    if (imputed) Object.assign(spec,{mafPopulation:population, mafMin:Number(percent)/100,
      combinedR2Min:Number(r2), allowGuarded:guard})
    const key=JSON.stringify(spec)
    if (attempt.current?.key !== key) attempt.current={key,id:crypto.randomUUID()}
    setBusy(true)
    setError('')
    try {
      const result=await submit({...spec,requestKey:attempt.current.id})
      setJob(result.id)
      attempt.current=null
    } catch (e) {
      setError(e.message)
    } finally { setBusy(false) }
    return false
  }

  const canRequest = Boolean(options && products.length && donors.length && !exceedsLimit && !busy)
  return (
    <DlgModal isOpen={isOpen} toggle={() => { if (!busy) toggle() }} title="Request genotype data"
      width="min(39rem, calc(100vw - 1rem))" button={job ? null : 'Request'}
      buttonClose={job ? 'Close' : 'Cancel'} buttonEnable={() => canRequest} onSubmit={request}>
      <div class="genotype-request">
        {job ? (
          <div class="genotype-request-result" role="status">
            <p><strong>Request accepted.</strong></p>
            <p><a href={`#/genotype/${job}`}>View job {job}</a></p>
            <p>A download link will be emailed to {email}.</p>
          </div>
        ) : (
          <>
            <p class="genotype-request-count">{donors.length} selected {donors.length===1 ? 'donor' : 'donors'}</p>
            {options?.scope && <p class="genotype-request-scope" role="status">{options.scope}</p>}
            {options?.intervals?.length>0 && <details class="genotype-request-help">
              <summary>View covered intervals</summary>
              <p>Coordinates are 1-based and include both endpoints. Filters can remove variants within these intervals.</p>
              <ul class="genotype-intervals">
                {options.intervals.map(region=><li key={region}>{region}</li>)}
              </ul>
            </details>}
            {exceedsLimit && <p class="genotype-request-alert" role="alert">
              This selection exceeds the genotype request limit of {maxDonors} {maxDonors === 1 ? 'donor' : 'donors'}.
            </p>}
            {!options && !error && <p role="status">Checking genotype access...</p>}

            {options && (
              <>
                <p>Available donors will be included. The download lists omissions and their reasons.</p>
                <fieldset disabled={busy}>
                  <legend>Download formats</legend>
                  <div class="genotype-request-products">
                    {choices.filter(([value]) => options.products.includes(value)).map(([value, label]) => (
                      <label key={value}>
                        <input type="checkbox" checked={products.includes(value)} onChange={e => setProducts(
                          e.currentTarget.checked ? [...products, value] : products.filter(p => p !== value))} />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {!products.length && <p role="status">Choose at least one format.</p>}
                {imputed && <fieldset disabled={busy}>
                  <legend>Imputed variant filters</legend>
                  <div class="genotype-request-filters">
                    <label>Measure MAF in
                      <select value={population} onChange={e => setPopulation(e.currentTarget.value)}>
                        <option value="source">Source release</option>
                        <option value="selected">My delivered donors</option>
                      </select>
                    </label>
                    <label>Minimum MAF (%)
                      <input type="number" min="0" max="50" step="any" required value={percent}
                        onInput={e => setPercent(e.currentTarget.value)} />
                    </label>
                    <label>Minimum combined R2
                      <input type="number" min="0.3" max="1" step="any" required value={r2}
                        onInput={e => setR2(e.currentTarget.value)} />
                    </label>
                  </div>
                  {percent!=='' && Number(percent)>=0 && Number(percent)<=50 &&
                    <p class="genotype-maf" role="status">{Number(percent)===0 ? 'Optional MAF filter off' :
                      `${percent}% MAF = ${Number((Number(percent)/100).toPrecision(12))}`}</p>}
                  <label class="genotype-request-guard">
                    <input type="checkbox" checked={guard} onChange={e => setGuard(e.currentTarget.checked)} />
                    Include guard-flagged variants
                  </label>
                  <details class="genotype-request-help">
                    <summary>How the filters work</summary>
                    <p>Source MAF uses pooled batch frequencies. Selected MAF uses nonmissing dosages.
                      In ten diploid donors with complete dosage,
                      1% corresponds to 0.2 minor-allele copies.</p>
                    <p>Combined R2 is weighted by covered allele count in your download times
                      p(1 - p), where p is the source batch allele frequency. Use 0.4 for a sensitivity analysis.</p>
                    <p>A contributing batch flags a variant at R2 below 0.3 with at least ten expected minor-allele
                      copies in that source batch. The release requires combined R2 of at least 0.3 and five expected copies.</p>
                  </details>
                </fieldset>}
              </>
            )}

            {busy && <p role="status">Submitting genotype request...</p>}
            {error && <p class="genotype-request-alert" role="alert">{error}</p>}
            {optionsFailed && <button type="button" class="btn btn-light btn-sm app-btn"
              onClick={() => setOptionsRetry(n => n + 1)}>Retry access check</button>}
          </>
        )}
      </div>
    </DlgModal>
  )
}
