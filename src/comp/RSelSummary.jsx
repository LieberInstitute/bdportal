import {useState, useEffect, useRef, useCallback, useId} from 'preact/hooks'
import {rGlobs, useRData, smpBrTotals, dtFilters, dtaNames, useFltCtx,
  dtaBrains, anyActiveFilters, useLoginCtx, reqGenotypes, getBrSelData, getSelDatasets,
  dtBrXsel, getRegionCounts, getSelSampleData, subjXTable, updateBrCountsFromBrSet} from './RDataCtx'
import {Button} from 'reactstrap'
import {DlgDownload} from './DlgDownload'
import {DlgRequest} from './DlgRequest'
import {DlgSaveCSV} from './DlgSaveTable'
import {DlgReqGeno, getGenotypeOptions} from './DlgReqGeno'
import {useModal} from './useModal'
import {DlgBrUpload} from './DlgBrUpload'
import {formatBrNum} from './gutils'
import {navigateTo} from './header'
import './RSelSummary.css'

const plzlog = 'Sign in to download data.'

function BrSetButtons({ numbr, browse, brSet, getBrowseTable, login } ) {

  const [isFullBrSave, toggleFullBrSave]=useModal()
  const [isReqGeno, toggleReqGeno]=useModal()
  const [,token]=useLoginCtx()
  const [genotypeAccess,setGenotypeAccess]=useState(null)
  const [genotypeRetry,setGenotypeRetry]=useState(0)
  const genotypeNoteId=useId()
  const denyGenotypeAccess=useCallback(()=>setGenotypeAccess({token,state:'denied'}),[token])

  useEffect(()=>{
    if (!token) {
      setGenotypeAccess(null)
      return
    }
    const controller=new AbortController()
    getGenotypeOptions(token,controller.signal).then(options=>{
      if (!controller.signal.aborted) setGenotypeAccess({token,state:options ? 'allowed' : 'denied'})
    }).catch(()=>{
      if (!controller.signal.aborted) setGenotypeAccess({token,state:'unavailable'})
    })
    return ()=>controller.abort()
  },[token,genotypeRetry])

  function retryGenotypeCheck() {
    setGenotypeAccess(null)
    setGenotypeRetry(attempt=>attempt+1)
  }

  function clickBrBrowseButton() {
    navigateTo('brsel', 'browse')
  }

  function getBrNumSet() {
    return Array.from(brSet || dtBrXsel,brix=>formatBrNum(dtaBrains[brix][0]))
  }


  const genotypeState=token ? (genotypeAccess?.token===token ? genotypeAccess.state : 'checking') : 'signed-out'
  const genotypeNote={checking:'Checking genotype access...',denied:'Genotype access required.',
    unavailable:'Could not check genotype access.'}[genotypeState]
  const canRetryGenotype=genotypeState==='unavailable'
  const reqgenotip=!token ? plzlog : genotypeNote || 'Request genotype data for current selection';
  return <>
    <div id="brsetbtns" class="selection-actions">
      {!browse && <Button className="btn-sm app-btn main-action" onClick={clickBrBrowseButton}>Browse Set</Button>}
      <Button className="btn-sm app-btn" disabled={!login} onClick={toggleFullBrSave}
        title={!login ? plzlog : 'Export the selected brain set'}>Export Set</Button>
      <Button id="btnGtReq" className="btn-sm app-btn" disabled={genotypeState!=='allowed' && !canRetryGenotype}
        onClick={canRetryGenotype ? retryGenotypeCheck : toggleReqGeno} aria-describedby={genotypeNote ? genotypeNoteId : undefined}
        title={reqgenotip}>{canRetryGenotype ? 'Retry genotype check' : 'Request Genotypes'}</Button>
    </div>
    {genotypeNote && <p id={genotypeNoteId} role="status">{genotypeNote}</p>}
    {!login && <p>Sign in to export the set or request genotypes.</p>}
    <DlgSaveCSV getData={browse ? getBrowseTable : () => getBrSelData([0,1,2,3],brSet)}
      isOpen={isFullBrSave} fname={'brain_set_n'+numbr} toggle={toggleFullBrSave} />
    <DlgReqGeno getDonors={getBrNumSet} email={login+'@libd.org'} submit={reqGenotypes} isOpen={isReqGeno}
      toggle={toggleReqGeno} token={token} onAccessDenied={denyGenotypeAccess} />
  </>
}

function LoadBrList({brloaded, onBrList}) {
  const [open, toggle] = useModal()
  return <div class="selection-list">
    <Button className="btn-sm app-btn" onClick={() => brloaded ? onBrList([]) : toggle()}>
      {brloaded ? 'Clear Br# list' : 'Load Br# list'}
    </Button>
    {brloaded ? <span><b>{brloaded}</b> <span>{brloaded===1 ? 'brain loaded' : 'brains loaded'}</span></span>
      : <span>No brain list set.</span>}
    <DlgBrUpload isOpen={open} toggle={toggle} onSubmit={onBrList} />
  </div>
}

// copy the displayed summary, retaining blank cells under the spanning header
function summaryRows() {
  const table = document.getElementById('subjSummary')
  return Array.from(table.rows, row => Array.from(row.cells).flatMap(cell =>
    [cell.textContent.trim(), ...Array(cell.colSpan - 1).fill('')]))
}

function RnaActions({datasets, counts, samples, sheet, login}) {
  const [open, toggle] = useModal()
  if (!samples) return <p>No samples match. Clear a filter to broaden the selection.</p>

  const restricted = [...dtFilters.dset].filter(i => counts.dset[i] && dtaNames.dsetp[0][i] === 1)
  const protocols = dtaNames.proto[0].filter((_, i) => i && counts.proto[i] > 0)
  const regions = getRegionCounts()
  return <>
    {sheet ? <div class="selection-actions">
      <Button className="btn-sm app-btn main-action" onClick={() => navigateTo('rna', 'exp')}>Explore</Button>
      <Button className="btn-sm app-btn" disabled={!login} title={login ? 'Export selected samples' : plzlog} onClick={toggle}>Export</Button>
    </div> : <p>Apply a diagnosis and a dataset to explore or export expression.</p>}
    {sheet && !login && <p>Sign in to export expression data.</p>}
    {datasets.length > 0 && <div class="selection-details">
      {datasets.map(([name, count]) => <div key={name}><b>{name}</b> ({count})</div>)}
      <span>{regions.map(([name, count]) => name+' ('+count+')').join(', ')}</span>
      {protocols.length > 1 && <p>Protocols in this selection include {protocols.join(', ')}.</p>}
    </div>}
    {restricted.length ? <DlgRequest isOpen={open} toggle={toggle} />
      : <DlgDownload isOpen={open} toggle={toggle} getData={getSelSampleData} selsheet={sheet} getBrSum={summaryRows} />}
  </>
}

export default function RSelSummary({browse, brSet, brloaded, onBrList, selsheet, getBrowseTable}) {
  useFltCtx()
  const [login] = useLoginCtx()
  const [samples, counts, brCounts] = useRData()
  const [saveTotals, toggleTotals] = useModal()
  const first = useRef(true)
  if (first.current) {
    first.current = false
    // Browse can filter the original selection to a smaller set of subjects
    if (!browse && brCounts.act_brSet && brCounts.act_brSet !== dtBrXsel) updateBrCountsFromBrSet()
  }

  if (!smpBrTotals.length) return null
  const rna = rGlobs.selXType === 1
  const numbr = (brSet || dtBrXsel).size
  const show = anyActiveFilters(false) || browse
  const numSamples = rna ? samples[0].length : 0
  const datasets = rna ? getSelDatasets().filter(([, count]) => count > 0) : []
  return <div class="sel-summary">
    {!browse && <LoadBrList brloaded={brloaded} onBrList={onBrList} />}
    {(show || !rna) && <div class="selection-counts">
      <span><strong>{numbr}</strong> {numbr===1 ? 'subject' : 'subjects'}</span>
      {rna && <span><strong>{numSamples}</strong> {numSamples===1 ? 'sample' : 'samples'}</span>}
    </div>}
    {rna ? <RnaActions datasets={datasets} counts={counts} samples={numSamples} sheet={selsheet} login={login} />
      : !show ? <p>Apply a selection to see subject summaries.</p>
      : numbr ? <BrSetButtons numbr={numbr} browse={browse} login={login} getBrowseTable={getBrowseTable} brSet={brSet} />
      : <p>No subjects match. Clear a filter to broaden the selection.</p>}
    {show && numbr > 0 && <>
      <div class="selection-table" tabIndex={0} aria-label="Subject summary">{subjXTable(numbr)}</div>
      <Button className="btn-sm app-btn" onClick={toggleTotals}>Export totals</Button>
      <DlgSaveCSV title="Export subject summary table" getData={summaryRows} fname={'subject_summary_n'+numbr}
        isOpen={saveTotals} toggle={toggleTotals} />
      {!browse && !rna && <p>Only demographic filters and your Br# list carry over to other data types.</p>}
    </>}
  </div>
}
