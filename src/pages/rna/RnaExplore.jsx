import $ from 'jquery';
import { useEffect, useState } from "preact/hooks";
import { APP_BASE_URL } from '../../appcfg'
import './style.css';
import '../../comp/spinners.css';
import { Button, Input, CustomInput } from 'reactstrap'
import { ToastBox } from '../../comp/ToastBox'
import {
  subjXTable, getRegionCounts, getSelDatasets, getSelSampleData, dtBrXsel,
  checkGeneList, useScript, getRStagedJSON, getPlot, rGlobs, logAction } from '../../comp/RDataCtx';

import { clearTooltips, setupTooltips } from '../../comp/ui';

function showPlot(div, data) {
  //$(`#${div}`).css({'background-color':'yellow' })
  window.PLOTLYENV = { 'BASE_URL': 'https://plotly.com' };
  const gd = document.getElementById(div)
  if (data.config) {
    data.config.responsive = true;
    //Plotly.plot(gd, data);
    Plotly.newPlot(div, data);
  }
}

async function logPlot(plType, glst) { //log samples?
  if (rGlobs.login) {
    const ds=getSelDatasets();
    const datasets=ds.map((dd)=> dd[0]);
    let genes=glst;
    if (Array.isArray(glst)) genes=glst.join(',');
    return await logAction('explore', datasets, `plot-${plType}: ${genes}`);
  }
  return 1; //Promise.resolve(1);
}

function PlotControls({label, example, onClear, onPlot, busy}) {
  return (
    <div class="plot-controls">
      <label for="inglst">{label}</label>
      <div class="plot-input">
        <Input id="inglst" className="frm-input" placeholder={example} />
        <Button className="btn-sm app-btn" aria-label="Clear genes" disabled={busy} onClick={onClear}>&#x2715;</Button>
        <Button className="btn-sm app-btn" disabled={busy} onClick={onPlot}><b>Plot</b></Button>
        {busy && <div class="spinner-bars" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span>
        </div>}
      </div>
    </div>
  )
}

function ExpAgePlots({ samples, glstCheck, mgenes }) { //props.samples = sample IDs to plot
  const [plstatus, setPlStatus] = useState(0) // 0 - idle, 1 - building-plot

  function glstClear() {
    $('#inglst').val("")
    if (mgenes) mgenes[0]="";
    clearPlot()
  }

  function plotFetched(plotData, divName) {
    showPlot(divName, plotData)
    setPlStatus(0)
  }

  function clearPlot() {
    $(`#plot1`).html("")
  }

  async function onPlotClick() {
    let genes = $('#inglst').val().trim()
    if (mgenes) mgenes[0]=genes
    if (genes.length>1) await logPlot('age', genes);
    glstCheck(genes).then(glst => {
      clearPlot()
      if (glst.length == 0) return;
      // setFStatus(1) //enter plot prep state, show it somehow
      setPlStatus(1)
      //console.log(" curated gene list: ", gtlst)
      getPlot('age', samples, glst).then(
        res => res.json()
      ).then(fn => {
        let fname = "";
        if (fn.length > 1) fname = fn[1][0]
        if (fname) {
          getRStagedJSON(fname, plotFetched, 'plot1')
        }
      })
    }) //this returns the list of "valid" genes
  }

  useEffect( ()=> {
     if (mgenes && mgenes[0])
        $('#inglst').val(mgenes[0])
  }, [mgenes])

  return (
    <>
      <PlotControls label="Enter up to 5 genes to plot expression by subject age."
        example="e.g. SP4, TCF4, ZNF804A, DRD2" onClear={glstClear} onPlot={onPlotClick} busy={plstatus > 0} />
      <div id="plot1" class="plotly-graph-div">
        {plstatus > 0 && <span class="red-info-text">Building plot...</span>}
      </div>
    </>
  )

}

function ExpBoxPlots({ samples, glstCheck, mgenes, numregions }) {
  const [plstatus, setPlStatus] = useState(0) // 0 - idle, 1 - building-plot
  const [byRegion, setByRegion] = useState(false)
  function glstClear() {
    $('#inglst').val("")
    if (mgenes) mgenes[0]="";
    clearPlot()
  }

  function plotFetched(plotData, divName) {
    showPlot(divName, plotData)
    setPlStatus(0)
  }

  function clearPlot() {
    $(`#plot1`).html("")
  }

  async function onPlotClick() {
    let genes = $('#inglst').val().trim()
    if (mgenes) mgenes[0]=genes
    if (genes.length>1)
       await logPlot(byRegion ? 'box-region':'box-gene', genes);
    glstCheck(genes).then(glst => { //the list of valid genes
      clearPlot()
      if (glst.length == 0) return;
      if (byRegion && glst.length>1) glst = [ glst[0] ]
      // setFStatus(1) //enter plot prep state, show it somehow
      setPlStatus(1)
      //console.log(" curated gene list: ", gtlst)
      getPlot( byRegion ? 'box-region':'box-gene', samples, glst).then(
        res => res.json()
      ).then(fn => {
        let fname = "";
        //console.log(" getPlot returned fname =", fn)
        if (fn.length > 1) fname = fn[1][0]
        if (fname) {
          getRStagedJSON(fname, plotFetched, 'plot1')
        }
      })
    })
  }

  function clickByRegion() {
      const ckVal = $('#ckPlotByRegion')[0].checked
      console.log(" ckPlotByRegion =", ckVal)
      clearPlot()
      setByRegion(ckVal)
  }

  useEffect( ()=> {
    if (mgenes && mgenes[0])
    $('#inglst').val(mgenes[0])
   }, [mgenes])

  const prompt = byRegion
    ? 'Enter a gene to plot expression by brain region.'
    : 'Enter up to 8 genes to plot expression by diagnosis.'

  return (
    <>
      {numregions > 1 && <CustomInput type="checkbox" id="ckPlotByRegion" label="Plot gene by brain region"
        onChange={clickByRegion} checked={byRegion} />}
      <PlotControls label={prompt} example="e.g. COMT, TCF4, ZNF804A, DRD2, SNX19"
        onClear={glstClear} onPlot={onPlotClick} busy={plstatus > 0} />
      <div id="plot1" class="plotly-graph-div">
        {plstatus > 0 && <span class="red-info-text">Building plot...</span>}
      </div>
    </>
  )

}

const RnaExplore = ({ selData, mdata, style }) => {
  const [nav, setNav] = useState(mdata.xploreSection)

  const [geneCheckInfo, setGeneCheckInfo] = useState('')

  useEffect(() => {

    $('.toast').toast({ delay: 7000 })

    setupTooltips()
    return () => { //clean-up code
      clearTooltips()
    }
  }, [])

  useEffect(() => {
    if (geneCheckInfo.length > 1) {
      $("#tsGeneCheck").toast('show')
      //setTimeout( ()=> {setGeneCheckInfo('')}, 500 )
    }
  }, [geneCheckInfo])

  async function glstCheck(glst) {
    //must return an array of strings with the valid gene symbols
    setGeneCheckInfo('')
    //let glst=$('#inglst').val()
    const nogenes = "Please enter a valid list of gene symbols."
    if (!glst) {
      setGeneCheckInfo(nogenes)
      return [];
    }
    glst = glst.trim()
    //if (glst!==geneList) setGeneList(glst)
    if (glst.length < 2) { setGeneCheckInfo(nogenes); return [] }
    const garr = glst.split(/[,|;:.\s]+/).filter(s => s.length > 0).map(s => s.toUpperCase())

    //check list against the database
    let guniq = garr.filter((item, i, ar) => ar.indexOf(item) === i) //.sort();
    glst = guniq.join(',')
    const gvalid = []
    const dt = await checkGeneList(guniq, 'gencode25')
    /*
      .then( res => {
        return res.json()
      } )
      .then( dt => { */
    // 1st row: header, 2nd row: data = id, gene_id, symbol, type
    let rglst = null
    let gmiss = []
    if (dt.length > 1) {
      rglst = dt.slice(1).map(v => v[2])
      rglst = rglst.filter((item, i, ar) => ar.indexOf(item) === i) //.sort()
      guniq.forEach((v) => {
        if (rglst.indexOf(v) < 0) gmiss.push(v)
        else gvalid.push(v)
      })
    } else { gmiss.push(...guniq) }
    const msg = gmiss.length ? `Could not recognize gene symbols: ${gmiss.join(', ')}` :
      '';
    setGeneCheckInfo(msg)
    //}) .then
    // return glst
    return gvalid; //list of gene symbols found in the database
  }

  useScript("https://cdn.plot.ly/plotly-latest.min.js", "plotlyJS");

  function selectPlotType(id) {
    mdata.xploreSection = id
    setNav(id)
  }

  if (!rGlobs.validSelection) {
    return <p class="browse-empty">Apply sample filters in <b>Select</b> to explore expression.</p>
  }

  const smpData = getSelSampleData();
  const numsmp = smpData.samples.length;
  const numbr = dtBrXsel.size;
  const nRegions = getRegionCounts();

  return (
    <div class="rna-explore">
      <nav class="plot-tabs" aria-label="Plot type">
        <button type="button" aria-pressed={nav === 1} onClick={() => selectPlotType(1)}>Age Plot</button>
        <button type="button" aria-pressed={nav === 2} onClick={() => selectPlotType(2)}>Gene Boxplots</button>
      </nav>
      <section class="plot-content" aria-label="Expression plots">
        <div class="plot-selection">
          <div class="plot-selection-counts"><b>{numsmp}</b> samples, <b>{numbr}</b> subjects</div>
          <div class="plot-summary-scroll" tabIndex={0} aria-label="Subject summary">{subjXTable()}</div>
          <div class="plot-region-counts">
            <b>Brain regions (samples)</b>
            <ul>{nRegions.map(([region, count]) => <li key={region}>{region} ({count})</li>)}</ul>
          </div>
        </div>
        {nav === 1
          ? <ExpAgePlots samples={smpData.samples} glstCheck={glstCheck} mgenes={mdata.genelist} />
          : <ExpBoxPlots samples={smpData.samples} glstCheck={glstCheck} mgenes={mdata.genelist} numregions={nRegions.length} />}
      </section>
      {geneCheckInfo.length > 0 && <ToastBox id="tsGeneCheck" title="Information" text={geneCheckInfo} />}
    </div>
  )
}

export default RnaExplore;
