import $ from 'jquery';
import { h } from 'preact';
import {useEffect, useState, useReducer, useRef} from "preact/hooks";
import './style.css';
import {CustomInput} from 'reactstrap';
import axios from 'axios'
import {rGlobs, changeXType, RDataProvider, dtaNames, dtFilters,
	dtaBrains, dtBrXsel, updateBrCountsFromBrSet, dtBrCounts, dtaBrIdx, br2Smp,
	useRData, clearFilters, anyActiveFilters} from '../../comp/RDataCtx';
import { navRoutes } from '../../comp/header';
import RSelSummary from '../../comp/RSelSummary'
import { clearTooltips, setupTooltips } from '../../comp/ui';
import { formatBrNum } from '../../comp/gutils';
//dtBrXsel has the brains that passed the filters

/* import useSWR from 'swr'

const fetcher = url => axios.get(url).then(res => res.data)
const opts = { revalidateOnFocus:false }
*/
function arrShow(c) {
	return Array.isArray(c) ? c.map( (e, i) => (i ? <span><br />{e}</span> : <>{e}</>  ))
		   : c
}


const xtcols=['RNAseq', 'DNAm/450k', 'DNAm/WGBS', 'WGS'] // adjust this in the future as other exp data types are added
const xtcolors=['#c9e9d1', '#bfdeff', '#f6cdd1' , '#fff0c1',  '#dbd0f0']
//                 green,    blue,     red    ,   yellow,       purple
const xtgrey='#cdcdcd'
//const numsortCols=[   1,                                5,    6,       7,       8,       9,]
const basecols=['#','BrNum', 'Dx', 'Race', 'Sex', 'Age', 'PMI', 'BMI', 'MoD' ] //region columns to be added
const stickyWs=[54, 64]; // fixed widths for row number and BrNum only

function hasGuid(guid) {
	return String(guid || '').trim().length>0
}

function isGenotyped(brix) {
	// use the same has_geno flag as the Select page's with_gt filter
	return Boolean(dtaBrains[brix]?.[9])
}

function getBaseCols(showGuids, showGenotyped) {
	return [...basecols.slice(0, 2), ...(showGenotyped ? ['GT'] : []),
		...(showGuids ? ['GUID'] : []), ...basecols.slice(2)]
}

function getStickyCols(showGuids, showGenotyped) {
	return [0, 1, getBaseCols(showGuids, showGenotyped).indexOf('Dx')]
}

function getDemoCells(r, brint, guid, dxix, raix, six, age, pmi, bmi, mi, showGuids, showGenotyped, brix) {
	const cells=[`${r+1}.`, formatBrNum(brint)]
	if (showGenotyped) cells.push(isGenotyped(brix)
		? <span aria-label="Genotyped" title="Genotyped">{'\u2713'}</span> : '')
	if (showGuids) cells.push(`${guid}`)
	cells.push(`${dtaNames.dx[dxix]}`, `${dtaNames.race[raix]}`,
						`${dtaNames.sex[six]}`, age ?? '', pmi ?? '', bmi ?? '', `${dtaNames.mod[mi]}`)
	return cells
}

function getExportDemoCells(r, brint, guid, dxix, raix, six, age, pmi, bmi, mi, showGuids, showGenotyped, brix) {
	const cells=[`${r+1}`, formatBrNum(brint)]
	if (showGenotyped) cells.push(isGenotyped(brix) ? 1 : 0)
	if (showGuids) cells.push(`${guid}`)
	cells.push(`${dtaNames.dx[dxix]}`, `${dtaNames.race[raix]}`,
						`${dtaNames.sex[six]}`, age ?? '', pmi ?? '', bmi ?? '', `${dtaNames.mod[mi]}`)
	return cells
}

function eqSets(s1, s2) {
	if (s1.size!==s2.size) return false
  for (let e of s1) if (!s2.has(e)) return false;
	return true;
}

function setSignature(s) {
	const sig=[s.size]
	s.forEach(e => sig.push(e))
	return sig.join(',')
}

function getVisibleXTypes(showXTs) {
	const visible=[]
	xtcols.forEach( (e, i)=> {
		if (!showXTs || !showXTs.length || showXTs[i]) {
			visible.push({ ix:i, color:xtcolors[i] })
		}
	})
	return visible
}

// update brSet to have only the entries in dtBrXsel with
// having samples in all the exp. types in reqXtSet
// returns [ countCols, tableRows, fromCached ]
function prepTable(byRegion, mcache) {
	const brSig=setSignature(dtBrXsel)
  if (mcache && mcache.brSig==brSig && mcache.byRegion==byRegion)
      return [ ... mcache.r_data, true ] // [ rcols, rds ] did not change since last render
	const brseldata=[]
	const rds=[]
	let rcols=null

	//every render - prepare brseldata
	if (byRegion) {
		//TODO : build rds rows
		rcols=dtaNames.reg.slice(1) //just region names
		dtBrXsel.forEach( brix=> {
		  const [brint, guid, dxix, raix, six, age, pmi, mi, , , , bmi]=dtaBrains[brix] //  [ brint, guid, dx-idx, race-idx, sex-idx, age, pmi, mod-idx, has_seq, has_geno, dropped, bmi ]
			// array of [ xt0-smpcount, xt1smpcount, ... ] for each region
			const rxtcounts=rcols.map( () =>new Array(xtcols.length).fill(0) ) // zero init
			xtcols.forEach( (v,xt)=> {
				let sd = br2Smp[xt]; // array of [sample_id, reg-ix]
				if (sd && sd[brix]) { //get counts count per region for this brain
           sd[brix].forEach( smprg=> {
						   rxtcounts[smprg[1]-1][xt]++ //increment sample count for this region
					 } )
				}
			})
       rds.push([brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...rxtcounts])
		})
    if (mcache) { //memoize this
       mcache.brnum=dtBrXsel.size;
       mcache.brSig=brSig;
       mcache.byRegion=byRegion;
       mcache.r_data=[rcols, rds]
    }
		return [rcols, rds, false]
	}
  // simplified table, only total sample counts per experiment data type
  // rds should be array of [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, counts...]
	dtBrXsel.forEach( brix=> {
		const [brint, guid, dxix, raix, six, age, pmi, mi, , , , bmi]=dtaBrains[brix] //  [ brint, guid, dx-idx, race-idx, sex-idx, age, pmi, mod-idx, has_seq, has_geno, dropped, bmi ]
		const counts=[]
		xtcols.forEach( (v,xt)=> {
			let sd = br2Smp[xt];
			let snum = 0
			if (sd && sd[brix]) snum=sd[brix].length;
			counts.push(snum)
		})
		rds.push([brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...counts])
   })

   if (mcache) { //memoize this
    mcache.brnum=dtBrXsel.size;
    mcache.brSig=brSig;
    mcache.byRegion=byRegion;
    mcache.r_data=[xtcols, rds]
  }
  return [xtcols, rds]
}

//filter the brains table based on a set of brix
function tableFilter(tblrows, brset) {
	const rows=[]
  tblrows.forEach( r => {
		if (brset.has(r[0])) rows.push(r)
	})
	return rows
}

function getBrTblRow(rd, brix, i) {
	const [brint, guid, dxix, raix, six, age, pmi, mi, , , , bmi]=rd;
	let rs = br2Smp[0];
	let numrs = 0
	if (rs && rs[brix]) {
	  numrs=rs[brix].length;
	}
	let ds = br2Smp[1];
	let numds = 0
	if (ds && ds[brix]) {
	  numds=ds[brix].length;
	}
	let ws = br2Smp[2];
	let numws = 0
	if (ws && ws[brix]) {
	  numws=ws[brix].length;
	}
	return(<tr key={i}>
		<td>{i}.</td>	<td>{formatBrNum(brint)}</td><td>{guid}</td><td>{dtaNames.dx[dxix]}</td>
		<td>{dtaNames.race[raix]}</td> <td>{dtaNames.sex[six]}</td>	<td>{age ?? ''}</td>
		<td>{pmi ?? ''}</td> <td>{bmi ?? ''}</td> <td>{dtaNames.mod[mi]}</td>
		<td>{numrs}</td>	<td>{numds}</td>		<td>{numws}</td>
		{/* <td>{dropped ? 'dropped' : ''}</td> */}
	</tr>)
  }

const BrTable = ( props ) => {
	//const urls=[null, '/pgdb/brtable', '/pgdb/brseq'];
	const refData = useRef({
    brd: [],
		sortcol: 0,
		sortup: false, //sorting direction
		filteredRows: [],
		filteredTblRows: null,
		filteredBrSet: null,
		filteredBrSetVersion: -1,
  })
	const m=refData.current

	const baseColCount=getBaseCols(props.showGuids, props.showGenotyped).length
	const stickyCols=getStickyCols(props.showGuids, props.showGenotyped)
	const visibleXTypes=getVisibleXTypes(props.showXType)
	const stickySet = new Set(stickyCols)
	const lastStickyCol = stickyCols[2]

	function stickyStyle(col) {
		// Dx uses intrinsic table sizing; only the preceding sticky columns are fixed
		const order=stickyCols.indexOf(col)
		const left=stickyWs.slice(0, order).reduce((sum, w) => sum+w, 0)
		return { left, ...(order<2 ? { minWidth:stickyWs[order], maxWidth:stickyWs[order] } : {}) }
	}

	function renderRow(r, rd, byRegion) { //
		if (byRegion) { // rd is [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...rxtcounts]
			// rxtcounts are per-region arrays of counts (one for each xtype in every array)
			const [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...rxtcounts]=rd
			const outrd=getDemoCells(r, brint, guid, dxix, raix, six, age, pmi, bmi, mi, props.showGuids, props.showGenotyped, brix)
			return(<tr key={`tr${r}`}>{
			outrd.map(  (e,i)=> {
					let cl=null, st=null;
					if (stickySet.has(i)) {
						cl="app-sticky";
						st=stickyStyle(i)
					}
					return ((i===lastStickyCol) ?  <td key={`r${r}td${i}`} class={`${cl} br-dx`} style={st}><span>{e}</span></td>
							: <td key={`r${r}td${i}`} class={cl} style={st}> {e} </td>)
				})}
				{ //now output the region counts, by xtype in each region
					rxtcounts.map( (rc,i)=>{
				      return(<td key={`r${r}tc${i}`}> {
							  visibleXTypes.map( ({ix, color}) => {
								   const c=rc[ix]
								   return (<span key={`r${r}c${i}x${ix}`} class={ c ? "rxtc" : "rxtc0"}
									         style={ c ? {backgroundColor: color } : null } >{c}</span>) } )
					        }	 </td>) })
			 }
		</tr>)
	 }
		// --simplified rd: [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, counts...]
	 const [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...counts] =rd;
	 const outrd=getDemoCells(r, brint, guid, dxix, raix, six, age, pmi, bmi, mi, props.showGuids, props.showGenotyped, brix)
		 return(<tr key={`tr${r}`}>{
				outrd.map(  (e, i)=> {
				 let cl=null, st=null;
				 if (stickySet.has(i)) {
						cl="app-sticky";
						st=stickyStyle(i)
				 }
				 return ((i===lastStickyCol) ?  <td key={`r${r}td${i}`} class={`${cl} br-dx`} style={st}><span>{e}</span></td>
							 : <td key={`r${r}td${i}`} class={cl} style={st}> {e} </td> )
				 //return (<td key={i}> {e} </td>)
			 })}
			 { //now output the total sample counts by exp. type
				 visibleXTypes.map( ({ix, color})=>{
					 const c=counts[ix]
					 let spcl=null
					 spcl= c>0 ? "xtc" : "xtc0";
				 return (<td key={`r${r}td${ix+baseColCount}`}>
						 <span class={spcl} style={ c>0 ? {backgroundColor: color } : null }>{c}</span>
						 </td>)
				 })
			 }
		 </tr>)
	 }
	 function renderHeader(tblhdr) {
		 return ( tblhdr.map(  (e,i)=> {
				 let cl="app-sticky-top", st=null;
				 if (stickySet.has(i)) {
						cl="app-sticky-top-l";
						st=stickyStyle(i)
				 }
				 return ((i===lastStickyCol) ? <th key={`h${i}`} scope="col" class={`${cl} br-dx`} style={st}>{e}</th>
						: <th key={`h${i}`} scope="col" class={cl} style={st}>{e}</th>)
		 } ) )
	 }

  function sortByCol(e) {
		  let t=$(e.target)
	}

	const cntcols = []
	if (props.byRegion) {
		props.tblCols.forEach( e=>{
			cntcols.push(e)
		})
	} else {
		visibleXTypes.forEach( ({ix})=> {
			cntcols.push(props.tblCols[ix])
		})
	}

	let tblrows=m.filteredRows
	if (m.filteredTblRows!==props.tblRows || m.filteredBrSet!==props.brSet ||
			m.filteredBrSetVersion!==props.brSetVersion) {
		tblrows=tableFilter( props.tblRows, props.brSet ) //filter rows to render
		m.filteredRows=tblrows
		m.filteredTblRows=props.tblRows
		m.filteredBrSet=props.brSet
		m.filteredBrSetVersion=props.brSetVersion
	}
  const tblhdr=[...getBaseCols(props.showGuids, props.showGenotyped), ...cntcols]

  const tbclass = props.byRegion ? 'brtbl bregxt' : 'brtbl'
  return (
    <div id="br-tbl-rx-col" tabIndex={0} aria-label="Subject table">
      <table class={tbclass}>
        <thead><tr>{renderHeader(tblhdr)}</tr></thead>
        <tbody>{tblrows.map((rd, i) => renderRow(i, rd, props.byRegion))}</tbody>
      </table>
    </div>
  )

}
// ------------------- page content starts here
const BrBrowse = ( ) => {
     const refData=useRef( {
				 showXType: new Array(xtcols.length).fill(true),
				 reqXType: new Set(),
				 brSet:null,
				 brSetSig:'',
				 brSetVersion:0,
				 tblCols:[], //as built by prepTable()
				 tblRows:[], //as built by prepTable()
				 // --- cache
         cache: { brnum:0, byRegion:false, r_data: [null, null], fltXT: new Set(), fltByRegion:false }
		 })
     //const [winWidth, setwinWidth]=useState(0)
		 const m=refData.current;
		 const [byRegion, setByRegion]=useState(false)
		 const [showGuids, setShowGuids]=useState(false)
		 const [showGenotyped, setShowGenotyped]=useState(false)
		 const [, forceUpdate] = useReducer((x) => x + 1, 0);
		 //const [brSet, setBrSet] = useState(null)


    function toggleByRegion() {
      const next = !byRegion
      const [cols, rows] = prepTable(next, m.cache)
      m.tblCols = cols
      m.tblRows = rows
      setByRegion(next)
    }

	 function prepBrSet() {
     let cached=false;
		 [m.tblCols, m.tblRows, cached]=prepTable(byRegion, m.cache);
     if (m.brSet && cached && m.cache.fltByRegion==byRegion && eqSets(m.reqXType, m.cache.fltXT)) {
       return
     }
     const brSet=new Set()
     if (m.reqXType.size==0) { // no restrictions
  			dtBrXsel.forEach( brix=> {
  				brSet.add(brix)
  			})
        m.cache.fltXT=new Set(m.reqXType)
        m.cache.fltByRegion=byRegion
        const newBrSetSig=setSignature(brSet)
        if (!m.brSet || m.brSetSig!==newBrSetSig) {
          m.brSet=brSet
          m.brSetSig=newBrSetSig
          m.brSetVersion++
          updateBrCountsFromBrSet(m.brSet)
        }
        return
		 }
     //m.brSet rebuild from m.tblRows according to m.reqXType
     m.cache.fltXT=new Set(m.reqXType)
     m.cache.fltByRegion=byRegion
     if (byRegion) { //let pass only brains that have at least 1 region with all m.reqXType sequenced
       m.tblRows.forEach( (rd,i)=>{
          const [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...rxtcounts] =rd;
          for(let ri=0;ri<rxtcounts.length;ri++) {
            let reqmet=true
            m.reqXType.forEach( v=> { reqmet &= (rxtcounts[ri][v]>0) })
            if (reqmet) { brSet.add(brix); break }
          }
       })
     } else { // let pass only brains that have samples of all m.reqXType types
         m.tblRows.forEach( (rd,i)=>{
            const [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...counts] =rd;
            let reqmet=true
            m.reqXType.forEach( v=> { reqmet &= (counts[v]>0) })
            if (reqmet) brSet.add(brix)
         })
     }
     const newBrSetSig=setSignature(brSet)
     if (!m.brSet || m.brSetSig!==newBrSetSig) {
       m.brSet=brSet
       m.brSetSig=newBrSetSig
       m.brSetVersion++
       updateBrCountsFromBrSet(m.brSet) // rebuild brCounts.*2* ; brSet should be passed to RSelSummary
     }
	 }

	 function toggleXType(xt) {
		 //console.log("clicked xt=", xt, "showXType is:", m.showXType)
		 m.showXType[xt] = !m.showXType[xt]
		 //must trigger re-render to rebuild BrTable
		 //m.tblkey++;
		 forceUpdate();
	 }

	 function toggleReqXType(xt) {
		//console.log("clicked xt=", xt, " m.reqXType is:", m.reqXType)
		 if (m.reqXType.has(xt))
		    m.reqXType.delete(xt)
		 else m.reqXType.add(xt)
     forceUpdate();
	 }

	 function countGuidBrains(brSet) {
		 let count=0
		 if (!brSet) return count
		 brSet.forEach( brix=> {
			 const rd=dtaBrains[brix]
			 if (rd && hasGuid(rd[1])) count++
		 })
		 return count
	 }

   function getBrowseTable() { //for the SaveCSV dialog, get table data according to the current selections options
          //this should act similarly with the render functions as used in BrTable
          // same setup as in BrTable render:
          const cntcols = []
          const showXTs=m.showXType
          if (byRegion) {
            m.tblCols.forEach( r =>{
              const r_xt=[]
              //push <region>_<xn> for each showXType
              xtcols.forEach( (xn, xt)=> {
                if (m.showXType[xt]) r_xt.push(`${r}_${xn}`)
              })
              cntcols.push(...r_xt)
            })
          } else {
            m.tblCols.forEach( (e,i)=> {
              if (m.showXType[i]) cntcols.push(e)
            })
          }

          const tblrows = tableFilter( m.tblRows, m.brSet ) //filter rows to export according to current brSet
          //const tblhdr=[...basecols, ...cntcols]
          const rdata=[ [...getBaseCols(showGuids, showGenotyped), ...cntcols] ] // add header row
          if (byRegion) {
            tblrows.forEach( (rd, r)=>{
              const shcounts=[]
              const [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...rxtcounts]=rd
              const outrd=getExportDemoCells(r, brint, guid, dxix, raix, six, age, pmi, bmi, mi, showGuids, showGenotyped, brix)
              rxtcounts.forEach( (rc,i)=>{
                 rc.forEach( (c,j)=> {
                   if (showXTs[j]) outrd.push(c) //do not export unless shown
                 })
              })
              rdata.push(outrd)
            } )
            return rdata;
          }
          // simplified table:
          tblrows.forEach( (rd, r)=>{
            const [brix, brint, guid, dxix, raix, six, age, pmi, bmi, mi, ...counts] =rd;
            const outrd=getExportDemoCells(r, brint, guid, dxix, raix, six, age, pmi, bmi, mi, showGuids, showGenotyped, brix)
            counts.forEach( (c,i)=> {
                if (showXTs[i]) outrd.push(c);
            })
            rdata.push(outrd)
          } )
          return rdata;
   }


   useEffect(() => {
    $('.toast').toast({ delay: 7000 })
    setupTooltips()
    return ()=>{ //clean-up code
       clearTooltips()
    }
	 }, []);

  if (!anyActiveFilters(true)) {
    return <p class="browse-empty">Apply a filter in <b>Select</b> to browse subjects.</p>
  }

  prepBrSet()
  const guidCount = countGuidBrains(m.brSet)
  const genotypeCount = Array.from(m.brSet || []).filter(isGenotyped).length
  return (
    <div class="br-browse">
      <section class="browse-results" aria-label="Selected subjects">
        <div class="br-toolbar">
          <span class="br-toolbar-count"><b>{m.brSet.size}</b> subjects</span>
          <div class="br-toolbar-options">
            <CustomInput type="checkbox" id="ckShowGenotyped"
              label={<>Genotyped <span class="br-toolbar-n">({genotypeCount})</span></>}
              onChange={() => setShowGenotyped(!showGenotyped)} checked={showGenotyped} />
            <CustomInput type="checkbox" id="ckShowGuids"
              label={<>GUIDs <span class="br-toolbar-n">({guidCount})</span></>}
              onChange={() => setShowGuids(!showGuids)} checked={showGuids} />
            <CustomInput type="checkbox" id="ckByRegion" label="Counts by brain region"
              onChange={toggleByRegion} checked={byRegion} />
          </div>
        </div>
        <BrTable key={byRegion ? 'region' : 'total'} byRegion={byRegion}
          tblCols={m.tblCols} tblRows={m.tblRows} brSet={m.brSet}
          brSetVersion={m.brSetVersion} showXType={m.showXType}
          showGuids={showGuids} showGenotyped={showGenotyped} />
      </section>

      <aside class="browse-controls" aria-label="Browse filters and actions">
        <div id="rowFltCtl">
          <fieldset>
            <legend>Show sample counts</legend>
            {xtcols.map((title, xt) => (
              <CustomInput key={title} type="checkbox" id={`ckXt${xt}`}
                label={<><span class="xt-swatch" style={{backgroundColor: xtcolors[xt]}} />{title}</>}
                onChange={() => toggleXType(xt)} checked={m.showXType[xt]} />
            ))}
          </fieldset>
          <fieldset>
            <legend>{byRegion ? 'Require samples in the same region' : 'Require samples'}</legend>
            {xtcols.map((title, xt) => (
              <CustomInput key={title} type="checkbox" id={`ckAllXt${xt}`} label={title}
                onChange={() => toggleReqXType(xt)} checked={m.reqXType.has(xt)} />
            ))}
          </fieldset>
        </div>
        <div class="selection-summary">
          <RSelSummary browse brSet={m.brSet} getBrowseTable={getBrowseTable} />
        </div>
      </aside>
    </div>
  )
}

export default BrBrowse;
