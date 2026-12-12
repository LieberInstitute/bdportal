/* eslint-disable no-lonely-if */
import { h } from 'preact';
import $ from 'jquery';
import {useEffect, useState, useRef, useReducer} from "preact/hooks";
import '../../comp/ui.css';
import './style.css';

import {useFltCtx, useFltCtxUpdate, useRData, getFilterData, getFilterSet, getFilterCond,
	applyFilterSet, applyFilterCond, applyBrList, clearBrListFilter,
	getBrListFilter, clearFilters, dtFilters, buildRSE, saveRStagedFile} from '../../comp/RDataCtx'

import {FltMList} from '../../comp/FltMList'
import {Button, CustomInput} from 'reactstrap'

import RSelSummary from '../../comp/RSelSummary'
import AgeDualPanel from '../../comp/AgeDualPanel'

import {useMxSel, MxSelProvider} from './mxSelCtx'
import RMatrix from './RMatrix'
import { clearTooltips, setupTooltips } from '../../comp/ui';

//import axios from 'axios'
import { MW_SERVER } from '../../appcfg'

// the top-right info panel - only used to spawn the brmatrix toast right now
// items is an array of text lines to show
function TrPanel( ) {
	const [fltUpdId, fltFlip] = useFltCtx(); //external update, should update this component
	//
	//const [dlStatus, setDlStatus] = useState(0); // 0 = nothing, 1 = "preparing the file"
	const [ fDlPath, setFDlPath ] = useState(""); // ".." : loading, otherwise relative file path
	const [selcol, selregs, mxvals, dtxs] = useMxSel(); //when Matrix regions are clicked this gets updated

	let nhregs=0; //number of hilighted regions (not necessarily applied!)
	let clist='';
	const regions=[];
	const regc=[];
	let expType='';
	const refData = useRef({
			regSelApplied: false,
			showHint:false,
			expType:''
	})
	const m=refData.current
	if (selcol>0) { // selcol-1 : experiment type

	expType=['RNASeq', 'DNAm', 'WGS', 'scRNAseq', 'long RNAseq', 'small RNAseq' ][selcol-1];
		for (let i=0;i<selregs.length; i++) {
			if (selregs[i])
				nhregs++;
		}
	}
	if (nhregs && dtFilters.reg.size>0) m.regSelApplied=true
	m.showHint = (nhregs && !m.regSelApplied)
	m.expType=expType

	useEffect( ()=>{
				if (m.showHint) {
					$('#regSelInfo').toast('show')
				}
		} )

  const fileSaving= (fDlPath=='..')
	return (<div class="matrix-toast red-info-text">
		<div id="regSelInfo" class="toast hide" role="alert" aria-live="assertive" aria-atomic="true" data-delay="2000">
			<div class="toast-header-sm">
				{/* <img src="..." class="rounded mr-2" alt="..." /> */}
				<strong class="mr-auto" style="color:#777;">Information</strong>
				{/* <small>11 mins ago</small> */}
				<button type="button" class="ml-2 mb-1 mr-1 close" data-dismiss="toast" aria-label="Close">
					<span aria-hidden="true">&times;</span>
				</button>
			</div>
			<div class="toast-body mt-1 pt-0">
				Only subjects having {m.expType} samples in the <br /> selected brain regions
				will be considered after selection is applied
			</div>
		</div>
	</div>)

/*
return (<Row className="m-0 p-0 ml-3 mr-2 trinfo justify-content-center align-items-center red-info-text"
		 style="width:20rem;min-height:4rem;">
{showHint ? <> Only subjects having {expType} samples in the <br /> selected brain regions
			will be considered
</> : null}

</Row>)
*/
}

const BrMatrix = ({  tab, style }) => {
//if (tab!=='exp' && tab!=='rep') tab='sel'
const [, , , dataLoaded] = useRData()
const notifyUpdate = useFltCtxUpdate();
//const [brloaded, setBrLoaded] = useState(0)

const [, forceUpdate] = useReducer((x) => x + 1, 0);

const [clearCounter, setClearCounter] = useState(0)

//const [ageRangeState, setAgeRangeState]=useState([0,16,62]); // [ageRangeEnabled, agemin, agemax]
//console.log(" BrMatrix dataLoaded status: ", dataLoaded)
const refData=useRef( {
	ageRange:false, //default: age bins
	updList: { sex:0, age:0, race:0, dx:0 }
})
const m=refData.current

useEffect(() => {
  $('.toast').toast({ delay: 7000 })
  setupTooltips()
  return ()=>{ //clean-up code
     clearTooltips()
  }
}, []);

//if (!dataLoaded) return <h3>Loading..</h3>

// data loaded, we are safe to show the pages for this data type
//changeXType(0); //update counts etc.
//rGlobs.rebuildRMatrix=true;

function resetFilters() {
  clearFilters()
  //forceUpdate()
  //setHideNoSeq(false)
  //setHideNoGeno(false)
	setClearCounter(clearCounter + 1)
  notifyUpdate('clear')
	//simply triggers refresh, but for some components we want to trigger remount
}

function onBrListLoad(brlist) {
	if (!brlist || brlist.length==0) {
		clearBrListFilter()
		setClearCounter(clearCounter + 1)
		notifyUpdate('clear-brlist')
		//setBrLoaded(0)
		return 0
	}
	const n=applyBrList(brlist)
	if (!n) return 0
	setClearCounter(clearCounter + 1)
	notifyUpdate('brlist')
	return n
}

function toggleOnlySeq(e) {
	let v=e.target.checked;
	applyFilterCond('with_seq', v)
	//setHideNoSeq(v); //
	notifyUpdate('sequenced');
}

function toggleOnlyGeno(e) {
let v=e.target.checked;
applyFilterCond('with_gt', v)
//setHideNoGeno(v); //
notifyUpdate('genotyped');
}

function applyFilter(oset, fid) {
 applyFilterSet(fid) //this calls updateCounts()
 notifyUpdate(fid)
}

function onAgeSelection(customRange) {
  notifyUpdate(customRange?'age-range':'age')
	m.ageRange=customRange
}

const dta={ sex : getFilterData('sex'),
             dx : getFilterData('dx'),
           race : getFilterData('race'),
   }

//console.log(">>------------- rendering brmatrix page!")

const flt_onlySeq=getFilterCond('with_seq')
const flt_onlyGeno=getFilterCond('with_gt')
const brloaded=getBrListFilter().size

return (
  <MxSelProvider>
    <div class="selection-grid brain-select">
      <section class="selection-filters" aria-label="Demographic filters">
        <div class="selection-toolbar">
          <Button outline color="danger" className="btn-sm" onClick={resetFilters}
            title="Clear all selections">Clear</Button>
          <CustomInput type="checkbox" id="ckOnlyGenotyped" label="Genotyped"
            onChange={toggleOnlyGeno} checked={flt_onlyGeno} />
          <CustomInput type="checkbox" id="ckOnlySeq" label="Sequenced"
            onChange={toggleOnlySeq} checked={flt_onlySeq} />
        </div>
        <FltMList key={`dx${clearCounter}_${m.updList.dx}`} id="dx" width="100%" height="10rem"
          data={dta.dx} filter={getFilterSet} onApply={applyFilter} updateFilter />
        <FltMList key={`sx${clearCounter}_${m.updList.sex}`} id="sex" type="htoggle" width="100%"
          data={dta.sex} filter={getFilterSet} onApply={applyFilter} updateFilter />
        <AgeDualPanel key={`age${clearCounter}_${m.updList.age}`} width="100%" onAgeSelection={onAgeSelection} />
        <FltMList key={`race${clearCounter}_${m.updList.race}`} id="race" width="100%" height="none"
          data={dta.race} filter={getFilterSet} onApply={applyFilter} updateFilter />
      </section>

      <section class="matrixWrap" aria-label="Samples by brain region">
        <RMatrix />
      </section>

      <aside class="selection-summary" aria-label="Selection summary">
        <RSelSummary brloaded={brloaded} onBrList={onBrListLoad} />
      </aside>
      <TrPanel />
    </div>
  </MxSelProvider>
)
}

export default BrMatrix;
