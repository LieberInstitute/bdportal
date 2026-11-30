import {useEffect,useState} from 'preact/hooks'
import {useLoginCtx} from './RDataCtx'
import {MW_SERVER} from '../appcfg'

export function GenotypeJob({id}) {
  const [login,token]=useLoginCtx()
  const [job,setJob]=useState(null)
  const url=MW_SERVER+'/gtreq/'+encodeURIComponent(id)
  useEffect(()=>{
    let active=true, timer
    setJob(null)
    async function status() {
      try {
        const res=await fetch(url+'/status',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({tok:token})})
        const state=await res.json()
        if (!active) return
        setJob(state)
        if (['queued','running'].includes(state.state)) timer=setTimeout(status,5000)
      } catch {
        if (active) setJob({message:'Could not read job status.'})
      }
    }
    if (login) status()
    return ()=>{active=false;clearTimeout(timer)}
  },[url,login,token])
  return <section><h2>Genotype download</h2>
    <p>{login ? job?.message || job?.state || 'Checking request...' : 'Sign in to access your request.'}</p>
    {login && job?.state==='ready' && <form action={url+'/download'} method="post">
      <input type="hidden" name="tok" value={token}/><button>Download archive</button>
    </form>}</section>
}
