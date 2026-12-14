import { useState } from 'preact/hooks'
import { dtaBrains, dtaNames, dtXsel } from '../../comp/RDataCtx'
import { formatBrNum } from '../../comp/gutils'

// rebuild from the same filtered sample rows used for plots and downloads
export default function RnaReports() {
  const [bySubject, setBySubject] = useState(false)
  const samples = dtXsel[0]
  if (!samples.length) return <p class="browse-empty">No samples match the current filters.</p>

  const rows = new Map()
  const totals = new Map()
  for (const [brain, , dataset, region] of samples) {
    const id = bySubject ? brain : dataset
    if (!rows.has(id)) rows.set(id, { n: 0, regions: new Map() })
    const row = rows.get(id)
    row.n++
    row.regions.set(region, (row.regions.get(region) || 0) + 1)
    totals.set(region, (totals.get(region) || 0) + 1)
  }
  const regions = [...totals.keys()].sort((a,b) => a-b)
  const ids = [...rows.keys()].sort((a,b) => bySubject ? dtaBrains[a][0]-dtaBrains[b][0] : a-b)
  const fields = bySubject ? ['BrNum', 'Dx', 'Sex', 'Race', 'Age', 'PMI', 'BMI'] : ['Dataset']

  function labels(id) {
    if (!bySubject) return [dtaNames.dset[0][id]]
    const [br, , dx, race, sex, age, pmi, , , , , bmi] = dtaBrains[id]
    return [formatBrNum(br), dtaNames.dx[dx], dtaNames.sex[sex], dtaNames.race[race], age, pmi, bmi]
  }

  return <section class="rna-counts">
    <div class="rna-count-controls">
      <h2>RNA-seq samples by region</h2>
      <div class="plot-tabs">
        <button aria-pressed={!bySubject} onClick={() => setBySubject(false)}>By dataset</button>
        <button aria-pressed={bySubject} onClick={() => setBySubject(true)}>By subject</button>
      </div>
    </div>
    <p>Showing {samples.length} samples in {rows.size} {bySubject ? 'subjects' : 'datasets'}.
      Change filters in <a href="#/rna/sel">Select</a>.</p>
    <div key={fields[0]} class="rna-count-scroll" tabIndex={0} role="region" aria-label="Sample counts">
      <table aria-label="RNA-seq samples by region">
        <thead>
          <tr>{[...fields, 'Samples', ...regions.map(r=>dtaNames.reg[r])].map(h=><th scope="col" key={h}>{h}</th>)}</tr>
          <tr><th scope="row" colSpan={fields.length}>Total</th><td>{samples.length}</td>
            {regions.map(r=><td key={r}>{totals.get(r)}</td>)}</tr>
        </thead>
        <tbody>{ids.map(id => {
          const row = rows.get(id)
          const [name, ...info] = labels(id)
          return <tr key={id}><th scope="row">{name}</th>
            {info.map((value,i)=><td key={fields[i+1]}>{value ?? ''}</td>)}
            <td><b>{row.n}</b></td>
            {regions.map(r=><td key={r}>{row.regions.get(r) || ''}</td>)}
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>
}
