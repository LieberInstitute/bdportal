import { useState } from 'preact/hooks'
import { DlgModal } from './DlgModal'
import { buildRSE, saveRStagedFile, checkGeneList, logAction } from './RDataCtx'
import { saveFile, rowCSV } from './gutils'
import './DlgDownload.css'

const products = [
  ['m', 'Sample metadata', 'Sample_Metadata'],
  ['g', 'Gene', 'Gene', 'RPKM'],
  ['t', 'Transcript', 'Tx', 'TPM'],
  ['e', 'Exon', 'Exon', 'RPKM'],
  ['j', 'Junction', 'Jxn', 'RP10M'],
  ['summary', 'Subject summary', 'Br_Counts'],
  ['selection', 'Selection details', 'Selection_Info']
]

export function DlgDownload({ getData, getBrSum, selsheet, toggle, isOpen }) {
  const [{ datasets, samples }, setSelection] = useState({ datasets: [], samples: [] })
  const [prefix, setPrefix] = useState('')
  const [format, setFormat] = useState('rda')
  const [normalized, setNormalized] = useState(true)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [saved, setSaved] = useState({})

  function reset() {
    setError('')
    setInfo('')
    setSaved({})
  }

  function afterOpen() {
    const selection = getData()
    setSelection(selection)
    const name = selection.datasets.join('.')
    setPrefix(name.length > 120 ? 'RNAseq' : name)
    setInput('')
    reset()
  }

  async function prepare(feature, filename, unit) {
    if (busy) return
    setBusy(feature)
    setError('')
    setInfo('')
    try {
      // an invalid or separator-only gene list must never expand to all genes
      if (feature === 'check') {
        const genes = await checkGeneList(input)
        setInfo(genes.length === 1 ? '1 gene recognized.' : genes.length+' genes recognized.')
        return
      }
      if (!/^\w[\w.() -]{0,149}$/.test(prefix)) throw new Error('Use a short file prefix starting with a letter, number or underscore.')
      const filter = unit || feature === 'selection'
      const genes = filter && input.trim() ? await checkGeneList(input) : []
      if (feature === 'summary' || feature === 'selection') {
        const table = feature === 'summary' ? getBrSum() : selsheet
        if (!table?.length) throw new Error('The selection table is empty.')
        // leave the original sheet untouched for repeated exports
        const rows = genes.length ? table.map((row, i) =>
          [...row, i === 0 ? 'Gene_list' : i === 1 ? genes.join(',') : '']) : table
        const csv = rows.map(rowCSV).join('')
        await logAction('export', datasets, csv)
        await saveFile(csv, filename, 'text/csv;charset=utf-8')
      } else {
        const dtype = !unit ? 'meta' : normalized ? unit.toLowerCase() : 'counts'
        const file = await buildRSE(filename, samples, feature, dtype, unit ? format : 'csv', genes)
        await logAction('export', datasets, 'rse-'+feature+': '+samples.join(','))
        await saveRStagedFile(file)
        setSaved(previous => ({ ...previous, [feature]: file }))
      }
      setInfo('Download requested for '+filename+'.')
    } catch (err) {
      setError(err.message || 'Download failed. Please retry.')
    } finally {
      setBusy('')
    }
  }

  const multi = datasets.length > 1
  return <DlgModal title="Export RNA-seq data" isOpen={isOpen} toggle={() => !busy && toggle()}
    onShow={afterOpen} width="min(39rem, 95vw)" onSubmit={() => false}>
    <div class="rna-download">
      <div class="download-heading"><strong>{samples.length} samples</strong> from {datasets.length} {multi ? 'datasets' : 'dataset'}</div>
      <fieldset disabled={!!busy}>
        <label class="download-field">File prefix
          <input id="fpre" class="frm-input" value={prefix} maxLength={150} onInput={e => {setPrefix(e.target.value); reset()}} />
        </label>
        <div class="download-options">
          <label>Expression format
            <select aria-label="Expression format" value={format} onChange={e => {setFormat(e.target.value); reset()}}>
              <option value="rda">RSE (.rda)</option>
              <option value="csv.gz">Table (.csv.gz)</option>
            </select>
          </label>
          <label>Values
            <select aria-label="Values" value={normalized ? 'normalized' : 'counts'} onChange={e => {setNormalized(e.target.value === 'normalized'); reset()}}>
              <option value="normalized">Normalized</option>
              <option value="counts">Raw counts</option>
            </select>
          </label>
        </div>
        <label for="download-genes">Filter expression by gene symbol (optional)</label>
        <div class="download-field">
          <input id="download-genes" class="frm-input" value={input} placeholder="All genes"
            onInput={e => {setInput(e.target.value); reset()}}
            onKeyDown={e => {if (e.key === 'Enter') {e.preventDefault(); prepare('check')}}} />
          <button type="button" class="btn btn-sm app-btn" disabled={!input} onClick={() => prepare('check')}>Check</button>
        </div>
      </fieldset>
      {error && <div role="alert" class="text-danger">{error}</div>}
      <div role="status">{busy ? (busy === 'check' ? 'Checking symbols...' : 'Preparing download...') : info}</div>
      {products.map(([feature, label, suffix, unit]) => {
        const filename = prefix+'_'+suffix+'_n'+samples.length+'.'+(unit ? format : 'csv')
        const single = multi && ['e','j'].includes(feature)
        const blocked = single || (feature === 't' && !normalized)
        return <div class="download-item" key={feature}>
          <div><b>{label}{unit && normalized ? ' ('+unit+')' : ''}</b>
            <small>{single ? 'Select one dataset.' : blocked ? 'Available as normalized TPM only.' : filename}</small>
          </div>
          {saved[feature] && <button type="button" class="btn btn-link btn-sm" disabled={!!busy}
            onClick={() => saveRStagedFile(saved[feature])}>Get again</button>}
          <button type="button" class="btn btn-sm app-btn" disabled={blocked || !!busy || !samples.length}
            aria-label={'Download '+label} onClick={() => prepare(feature, filename, unit)}>Download</button>
        </div>
      })}
      {!multi && <p class="mb-0 mt-2">Junctions include those reported in any selected year. If a year did not report a junction, its samples have NA (empty in CSV). A zero is a measured count.</p>}
    </div>
  </DlgModal>
}
