import { useRef, useState } from 'preact/hooks'
import { DlgModal } from './DlgModal'

const choices = [['vcf','Imputed VCF'], ['bcf','Imputed BCF'], ['pgen','Dosage PGEN'],
  ['typed','Typed VCFs'], ['idat','Raw IDAT pairs']]

export function DlgReqGeno({isOpen,toggle,getDonors,submit,email}) {
  const [population,setPopulation]=useState('source')
  const [percent,setPercent]=useState('1')
  const [r2,setR2]=useState('0.8')
  const [guard,setGuard]=useState(false)
  const [products,setProducts]=useState(['vcf'])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [job,setJob]=useState('')
  const attempt=useRef(null)
  const imputed=products.some(p=>['vcf','bcf','pgen'].includes(p))
  const donors=isOpen ? getDonors() : []

  async function request() {
    if (busy || !products.length || job) return false
    const spec={brnums:donors.slice().sort(), products:products.slice().sort()}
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

  return <DlgModal isOpen={isOpen} toggle={()=>{if (!busy) toggle()}} title="Request genotype data"
    button={job ? null : 'Request'} buttonClose={job ? 'Close' : 'Cancel'}
    onShow={()=>{setJob('');setError('')}} buttonEnable={()=>products.length>0 && !busy} onSubmit={request}>
    {job ? <p role="status">Request accepted. <a href={'#/genotype/'+job}>View job {job}</a>.
      A download link will be emailed to {email}.</p> :
      <fieldset disabled={busy}>
        <legend>{donors.length} selected donors</legend>
        <p>Available donors will be included. The download lists omissions and their reasons.</p>
        {choices.map(([value,label])=><label className="d-block" key={value}>
          <input type="checkbox" checked={products.includes(value)} onChange={e=>setProducts(
            e.currentTarget.checked ? [...products,value] : products.filter(p=>p!==value))}/> {label}</label>)}
        {imputed && <fieldset>
          <legend>Imputed variant filters</legend>
          <label>Measure MAF in <select value={population} onChange={e=>setPopulation(e.currentTarget.value)}>
            <option value="source">Source release</option><option value="selected">My delivered donors</option>
          </select></label>
          <label className="d-block">Minimum MAF (%) <input type="number" min="0" max="50" step="any" required
            value={percent} onInput={e=>setPercent(e.currentTarget.value)}/> ({Number(percent)/100} as a fraction)</label>
          <p>The source release uses saved imputation batch frequencies. In ten diploid donors with complete dosage,
            1% corresponds to 0.2 minor-allele copies.</p>
          <label>Minimum combined R2 <input type="number" min="0.3" max="1" step="any" required
            value={r2} onInput={e=>setR2(e.currentTarget.value)}/></label>
          <p>Weighted across batches represented in your download. The sensitivity setting is 0.4.</p>
          <label><input type="checkbox" checked={guard} onChange={e=>setGuard(e.currentTarget.checked)}/>
            Include guard-flagged variants</label>
          <p>A contributing batch flags a variant at R2 below 0.3 with at least ten expected minor-allele
            copies in that source batch. The release requires combined R2 of at least 0.3 and five expected copies.</p>
        </fieldset>}
        {error && <p role="alert">{error}</p>}
      </fieldset>}
  </DlgModal>
}
