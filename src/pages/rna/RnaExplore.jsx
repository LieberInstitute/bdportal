import { useEffect, useRef, useState } from 'preact/hooks'
import { Button, CustomInput, Input } from 'reactstrap'
import {
  checkGeneList, dtBrXsel, dtXsel, getPlot, getRegionCounts,
  getRStagedJSON, getSelSampleData, logAction, rGlobs, subjXTable
} from '../../comp/RDataCtx'
import './style.css'

export default function RnaExplore({ mdata }) {
  const [nav, setNav] = useState(mdata.xploreSection)
  const [byRegion, setByRegion] = useState(false)
  const [input, setInput] = useState(mdata.genelist[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const graph = useRef(null)
  const plotly = useRef(null)

  useEffect(() => {
    const node = graph.current
    return () => { if (node) plotly.current?.purge(node) }
  }, [])

  if (!rGlobs.validSelection) {
    return <p class="browse-empty">Apply sample filters in <b>Select</b> to explore expression.</p>
  }

  const regions = getRegionCounts()
  const age = nav === 1
  const type = age ? 'age' : byRegion ? 'box-region' : 'box-gene'
  const limit = age ? 5 : byRegion ? 1 : 8
  const prompt = age ? 'Enter up to 5 genes to plot expression by subject age.'
    : byRegion ? 'Enter a gene to plot expression by brain region.'
    : 'Enter up to 8 genes to plot expression by diagnosis.'

  function clearPlot() {
    if (graph.current) {
      plotly.current?.purge(graph.current)
      graph.current.style.minWidth = '0'
    }
    setError('')
    setTitle('')
  }

  function edit(value) {
    clearPlot()
    mdata.genelist[0] = value
    setInput(value)
  }

  function selectTab(id) {
    if (nav === id) return
    clearPlot()
    mdata.xploreSection = id
    setNav(id)
  }

  async function plot(event) {
    event.preventDefault()
    if (busy) return
    clearPlot()
    setBusy(true)
    const node = graph.current
    const { datasets, samples } = getSelSampleData()
    try {
      const genes = await checkGeneList(input, limit)
      if (node !== graph.current) return
      const file = await getPlot(type, samples, genes)
      const [figure, { default: Plotly }] = await Promise.all([
        getRStagedJSON(file), import('plotly.js-cartesian-dist-min')
      ])
      if (node !== graph.current) return
      plotly.current = Plotly
      const config = { ...figure.config, responsive: true, showSendToCloud: false, displaylogo: false,
        toImageButtonOptions: { filename: type+'-'+genes.join('-').replaceAll('/', '_') } }
      // PL/R computes log2(RPKM + 1). ggplot facets store the axis label in an annotation
      const layout = figure.layout || {}
      const units = 'log2(RPKM + 1)'
      if (layout.yaxis?.title === 'log2rpkm') layout.yaxis.title = units
      for (const label of layout.annotations || []) {
        if (label.text === 'log2rpkm' && label.textangle === -90) label.text = units
      }
      // a separate heading wraps on narrow screens. a single age series may have no legend
      const heading = layout.title?.text || ''
      setTitle(age ? [genes.join(', '), heading].filter(Boolean).join(' | ') : heading)
      delete layout.title
      const facets = Object.keys(layout).filter(key => /^xaxis[0-9]*$/.test(key)).length
      node.style.minWidth = facets > 1 ? Math.min(4,facets)*200+'px' : '0'
      if (node.clientWidth < 550) {
        layout.legend = { ...layout.legend, orientation: 'h', x: 0, y: -.23, xanchor: 'left', yanchor: 'top' }
      }
      await Plotly.newPlot(node, figure.data, layout, config)
      await logAction('explore', datasets, 'plot-'+type+': '+genes.join(','))
    } catch (err) {
      setError(err.message || 'Unable to build the plot. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  return <div class="rna-explore">
    <nav class="plot-tabs" aria-label="Plot type">
      <button type="button" disabled={busy} aria-pressed={age} onClick={() => selectTab(1)}>Age Plot</button>
      <button type="button" disabled={busy} aria-pressed={!age} onClick={() => selectTab(2)}>Gene Boxplots</button>
    </nav>
    <section class="plot-content" aria-label="Expression plots">
      <div class="plot-selection">
        <div class="plot-selection-counts"><b>{dtXsel[0].length}</b> samples, <b>{dtBrXsel.size}</b> subjects</div>
        <div class="plot-summary-scroll" tabIndex={0} aria-label="Subject summary">{subjXTable()}</div>
        <div class="plot-region-counts">
          <b>Brain regions (samples)</b>
          <ul>{regions.map(([region, count]) => <li key={region}>{region} ({count})</li>)}</ul>
        </div>
      </div>
      {!age && regions.length > 1 && <CustomInput type="checkbox" id="ckPlotByRegion" label="Plot gene by brain region"
        onChange={e => { clearPlot(); setByRegion(e.target.checked) }} checked={byRegion} disabled={busy} />}
      <form class="plot-controls" onSubmit={plot}>
        <label for="inglst">{prompt}</label>
        <div class="plot-input">
          <Input id="inglst" className="frm-input" placeholder={!age && byRegion ? 'e.g. BDNF' : 'e.g. SP4, TCF4, ZNF804A, DRD2'}
            disabled={busy} value={input} onInput={e => edit(e.target.value)} />
          <Button type="button" className="btn-sm app-btn" aria-label="Clear genes" disabled={busy} onClick={() => edit('')}>&#x2715;</Button>
          <Button type="submit" className="btn-sm app-btn" disabled={busy}><b>Plot</b></Button>
          {busy && <span role="status">Building plot...</span>}
        </div>
        {error && <div role="alert" class="text-danger mt-2">{error}</div>}
      </form>
      {title && <h3 class="plot-title">{title}</h3>}
      <div class="plot-frame"><div ref={graph} id="plot1" class="plotly-graph-div" /></div>
    </section>
  </div>
}
