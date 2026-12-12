import { useEffect, useState } from 'preact/hooks'
import { useLoginCtx } from './RDataCtx'
import { MW_SERVER } from '../appcfg'
import './GenotypeJob.css'

const messages = {
  queued: 'Request queued.',
  running: 'Preparing your genotype archive...',
  ready: 'Your genotype archive is ready.',
  failed: 'Genotype extraction failed.'
}

const responseMessages = {
  403: 'Genotype download permission required.',
  404: 'Unknown request.',
  410: 'Request expired.'
}

export function GenotypeJob({ id }) {
  const [login, token] = useLoginCtx()
  const [job, setJob] = useState(null)
  const [retry, setRetry] = useState(0)
  const url = `${MW_SERVER}/gtreq/${encodeURIComponent(id)}`
  const current = job?.url === url && job.login === login ? job : null

  useEffect(() => {
    setJob(null)
    if (!login) return
    const controller = new AbortController()
    let timer

    function update(status) {
      if (!controller.signal.aborted) setJob({ url, login, ...status })
    }

    async function checkStatus() {
      try {
        const response = await fetch(`${url}/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tok: token }),
          signal: controller.signal
        })
        const result = await response.json().catch(() => null)
        if (controller.signal.aborted) return
        if (!response.ok) {
          update({
            state: 'error',
            message: result?.message || responseMessages[response.status] || 'Could not read job status.',
            retryable: response.status >= 500 || [408, 429].includes(response.status)
          })
          return
        }
        if (!Object.hasOwn(messages, result?.state)) throw new Error()
        update({ state: result.state, message: result.message || messages[result.state] })
        if (result.state === 'queued' || result.state === 'running') {
          timer = setTimeout(checkStatus, 5000)
        }
      } catch {
        update({ state: 'error', message: 'Could not read job status.', retryable: true })
      }
    }

    checkStatus()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [url, login, token, retry])

  function retryStatus() {
    setRetry(n => n + 1)
  }

  const failed = login && ['error', 'failed'].includes(current?.state)
  return (
    <section class="genotype-job" aria-labelledby="genotype-job-title">
      <h2 id="genotype-job-title">Genotype download</h2>
      <p class={failed ? 'genotype-job-alert' : ''} role={failed ? 'alert' : 'status'}>
        {login ? current?.message || 'Checking request...' : 'Sign in to access your request.'}
      </p>
      {login && current?.retryable && (
        <button type="button" class="btn btn-light btn-sm app-btn" onClick={retryStatus}>Retry status check</button>
      )}
      {login && current?.state === 'ready' && (
        <form action={`${url}/download`} method="post">
          <input type="hidden" name="tok" value={token} />
          <button type="submit" class="btn btn-light btn-sm app-btn">Download archive</button>
        </form>
      )}
    </section>
  )
}
