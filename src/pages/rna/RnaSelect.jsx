/* eslint-disable no-lonely-if */
import $ from 'jquery';
import { h } from 'preact';
import { useEffect, useState, useRef } from "preact/hooks";
import '../../comp/ui.css';
import './style.css';

import {
  useFltCtxUpdate, useRData, getFilterData, getFilterSet, applyFilterSet,
  clearFilters, getDatasetCitation, getDatasetName,  getDatasetDegFile, getEqtlUrls,
  rGlobs, applyBrList, clearBrListFilter, getBrListFilter, anyActiveFilters, getFilterAgeRange,
  getFilterNames, saveStaticDataFile, arraySMerge, useLoginCtx, subsetCounts, dtXsel} from '../../comp/RDataCtx'

import { FltMList } from '../../comp/FltMList'
import { Button } from 'reactstrap'
import { ToastBox } from '../../comp/ToastBox'
import RSelSummary from '../../comp/RSelSummary'
import AgeDualPanel from '../../comp/AgeDualPanel'
import { clearTooltips, setupTooltips } from '../../comp/ui';


function Citation({reference}) {
  const [authors,title,journal,...links]=reference.split('|')
  return <div>
    <b>{title}</b><br />{authors}, <i>{journal}</i>
    {links.map(link=>{
      const [type,...parts]=link.split(':')
      const prefix={doi:'https://doi.org/',pmid:'https://pubmed.ncbi.nlm.nih.gov/',https:'https:'}[type.toLowerCase()]
      if (!prefix || !parts.length) return null
      return <a key={link} class="ml-2" href={prefix+parts.join(':')} target="_blank" rel="noreferrer">
        {type==='https' ? 'Article' : type.toUpperCase()}
      </a>
    })}
  </div>
}

function DSetInfo({dix}) {
  const [login]=useLoginCtx()
  if (!dix) return null
  const degfile=getDatasetDegFile(dix)
  const ref=getDatasetCitation(0,dix)
  const [ueqtl,ude,udev]=getEqtlUrls(dix)
  if (!ref && !degfile && !ueqtl && !ude && !udev) return null
  return (
    <div class="dataset-info">
      <span class="dsetname">{getDatasetName(0,dix)}</span>
      {ref.split('||').filter(Boolean).map(reference=><Citation key={reference} reference={reference} />)}
      {(ueqtl || ude || udev || degfile) && <div class="dataset-info-links">
        {ueqtl && <a href={ueqtl} rel="noreferrer" target="_blank">eQTLs</a>}
        {ude && <a href={ude} rel="noreferrer" target="_blank">Differential expression</a>}
        {udev && <a href={udev} rel="noreferrer" target="_blank">Developmental plots</a>}
        {degfile && <span title={login ? 'Download degradation matrix for this dataset' : 'Sign in to download degradation data'}>
          <Button id="degdlBtn" disabled={!login} className="btn-sm app-btn"
            onClick={() => saveStaticDataFile('degradation/'+degfile)}>Degradation data</Button>
        </span>}
      </div>}
    </div>
  )
}

function YearFilter({onSelect}) {
  if (subsetCounts.size < 2) return null
  const filter=getFilterSet('subset')
  const rows=[...subsetCounts].sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true}))
  const total=rows.reduce((n,[,count])=>n+count,0)
  return <div class="dataset-years" role="group" aria-label="Dataset year">
    {[['',total],...rows].map(([key,count])=>
      <button type="button" key={key} aria-pressed={key ? filter.has(key) : !filter.size}
        onClick={()=>onSelect(key)}>
        {key ? key.replace(/^.*[-_]year(\d+)$/i,'Year $1') : 'All years'} <b>{count}</b>
      </button>)}
  </div>
}

const RnaSelect = ({ style }) => {
  const [, , , dataLoaded] = useRData()
  const notifyUpdate = useFltCtxUpdate();

  const [clearCounter, setClearCounter] = useState(0)

  const [dsetInfo, setDsetInfo]=useState(null)
  const datasets=getFilterSet('dset')
  const activeDataset=datasets.size===1 ? [...datasets][0] : 0

  const refData=useRef( {
    ageRange:false, //default: age bins
    updList: { sex:0, age:0, reg:0, race:0, dset:0, dx:0, proto:0  },
    lastAutosel: { sex:0, age:0, reg:0, race:0, dset:0, dx:0, proto:0  }

  })
  const m=refData.current

  useEffect(() => {

    $('.toast').toast({ delay: 7000 })

    setupTooltips()
    return ()=>{ //clean-up code
       clearTooltips()
    }
  }, [])

  if (!dataLoaded) return <h3>Loading..</h3>

  function resetFilters() {
    setDsetInfo(null)
    clearFilters()
    setClearCounter(clearCounter + 1)
    notifyUpdate('clear')
  }

  function onDatasetClick(dix, fid, sel) {
    setDsetInfo(sel.length===1 ? Number(sel[0]) : 0)
    $('#dsMultiWarn').toast(sel.length>1 ? 'show' : 'hide')
  }

  function chooseYear(value) {
    const filter=getFilterSet('subset')
    filter.clear()
    if (value) filter.add(value)
    applyFilterSet('subset')
    notifyUpdate('subset')
  }

  const dta={ sex : getFilterData('sex'),
  //const dtaAge=getFilterData('age')
           dx: getFilterData('dx'),
          race: getFilterData('race'),
          proto: getFilterData('proto'),
          dset : getFilterData('dset'),
          reg : getFilterData('reg')
   }
  const brloaded = getBrListFilter().size
  const showsel = anyActiveFilters(true); //ignore checkboxes (genotyped/seq)

  function applyFilter(oset, fid) {
    const autosel=fid==='dset'
    if (autosel) setDsetInfo(null)
    else m.lastAutosel[fid]=0
    // before updating the counts, clear previous autoselection
    if (autosel) {
      ['reg', 'proto', 'race', 'sex'].forEach( f=>{
        const fset=getFilterSet(f)
        if (fset.size==1 && fset.has(m.lastAutosel[f])) {
          fset.clear()
          m.lastAutosel[f]=0
          m.updList[f]++;
        }
      })
    }
    applyFilterSet(fid) //this will call updateCounts!
    //counts should be updated now!
    if (autosel) {
          //auto select non-zero reg, proto ONLY if ONLY ONE item has non-zero counts
          ['reg', 'proto', 'race', 'sex'].forEach( f=>{
            const fset=getFilterSet(f)
            if (fset.size==0) { //no previous selection, auto select if obvious
              const fd=getFilterData(f)
              const nzix=[]
              fd.forEach( d=>{
                 if (d[1]>0) nzix.push(d[3])
              })
              if (nzix.length==1) {
                fset.add(nzix[0])
                m.lastAutosel[f]=nzix[0]
                m.updList[f]++;
              }
            }
          })
    }
    notifyUpdate(fid)
  }

  function onAgeSelection(customRange) {
    notifyUpdate(customRange ? 'age-range' : 'age')
    m.ageRange=customRange
  }

  function onBrListLoad(brlist) {
    if (!brlist || brlist.length == 0) {
      //clearDsetInfo()
      //clearFilters()
      clearBrListFilter()
      setClearCounter(clearCounter + 1)
      notifyUpdate('clear-brlist')
      //setBrLoaded(0)
      return 0
    }
    const n = applyBrList(brlist)
    if (!n) return 0
    setDsetInfo(null)
    //since the above is clearing the filters:
    setClearCounter(clearCounter + 1)
    notifyUpdate('brlist')
    return n
  }

  // diagnosis and dataset are required. empty optional filters mean all
  let selectionSheet=null
  const sscols=[]
  let allSet=true
  rGlobs.validSelection=false;
  ['dx', 'sex', 'age', 'race', 'reg', 'dset', 'proto'].forEach(fid=>{
      if (!allSet) return
      if (fid==='age' && getFilterAgeRange().length===2) {
        sscols.push([[getFilterAgeRange().join('..'),1]])
        return
      }
      //regular sets
      const fset=getFilterSet(fid)

      if (fset.size==0 && (fid=='dx' || fid=='dset')) {
        allSet=false; return
      }
      //for everything else, none selected means all selected

      const fnames=getFilterNames(fid)
      const isAllSel= (fset.size==0 ? 1 : 0) //none selected means all selected
      let selarr=[]
      if (fid==='age') {
        selarr=fnames.slice(1).map(
           (n, i) => [ n, fset.has(i+1) ? 1 : isAllSel ]
         )
         sscols.push(selarr)
         return
      }
      selarr=dta[fid].map(
         fd => [ fnames[fd[3]], fset.has(fd[3]) ? 1 : isAllSel ]
        )
      sscols.push(selarr)
   })

   if (allSet && dtXsel[0]?.length) {
     rGlobs.validSelection=true
     const header=['Diagnosis','Diagnosis_selected','Sex','Sex_selected','Age','Age_selected',
       'Ancestry','Ancestry_selected','Brain_Region','Brain_Region_selected',
       'Datasets','Datasets_selected','Protocols','Protocols_selected']
     const subsets=getFilterSet('subset')
     if (subsetCounts.size>1) {
       header.push('DatasetSubset','Subset_selected')
       sscols.push([...subsetCounts.keys()].sort().map(name=>[name, Number(!subsets.size || subsets.has(name))]))
     }
     const flagged=dtXsel[0].filter(row=>row[6]).map(row=>[row[1],row[6]])
     if (flagged.length) {
       header.push('SAMPLE_ID','sample_flags')
       sscols.push(flagged)
     }
     selectionSheet=[header]
     arraySMerge(selectionSheet, sscols)
   }

  return (
    <div class="selection-grid rna-select">
      <section class="selection-filters" aria-label="Demographic filters">
        <div class="selection-toolbar">
          <Button outline color="danger" className="btn-sm" onClick={resetFilters}
            title="Clear all selections">Clear</Button>
          <span>Counts are RNA-seq samples</span>
        </div>
        <FltMList key={`dx${clearCounter}_${m.updList.dx}`} id="dx" width="100%" height="8.6rem"
          data={dta.dx} filter={getFilterSet} onApply={applyFilter} updateFilter />
        <FltMList key={`sx${clearCounter}_${m.updList.sex}`} id="sex" type="htoggle" width="100%"
          data={dta.sex} filter={getFilterSet} onApply={applyFilter} updateFilter />
        <AgeDualPanel key={`age${clearCounter}_${m.updList.age}`} width="100%" onAgeSelection={onAgeSelection} />
        <FltMList key={`race${clearCounter}_${m.updList.race}`} id="race" width="100%" height="7.4rem"
          data={dta.race} filter={getFilterSet} onApply={applyFilter} updateFilter />
      </section>

      <section class="rna-dataset-filters" aria-label="RNA-seq sample filters">
        <FltMList key={`ds${clearCounter}_${m.updList.dset}`} id="dset" height="16.4rem" width="100%"
          type="faketoggle" nocollapse class="fl-inset"
          data={dta.dset} filter={getFilterSet} onApply={applyFilter} updateFilter onClickItem={onDatasetClick} />
        {(dsetInfo===null || dsetInfo===activeDataset) && <YearFilter onSelect={chooseYear} />}
        <DSetInfo dix={dsetInfo ?? activeDataset} />
        <div class="rna-sample-filters">
          <FltMList key={`reg${clearCounter}_${m.updList.reg}`} id="reg" width="100%" height="18rem"
            data={dta.reg} filter={getFilterSet} onApply={applyFilter} updateFilter />
          <FltMList key={`prot${clearCounter}_${m.updList.proto}`} id="proto" type="toggle" nobars width="100%"
            data={dta.proto} filter={getFilterSet} onApply={applyFilter} updateFilter />
        </div>
      </section>

      <aside class="selection-summary" aria-label="Selection summary">
        <RSelSummary brloaded={brloaded} onBrList={onBrListLoad} selsheet={selectionSheet} />
      </aside>
      <ToastBox id="dsMultiWarn" title="Warning" text="Batch effect should be considered when selecting samples from multiple datasets." />
    </div>
  )
}

export default RnaSelect;
