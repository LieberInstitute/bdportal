import './ui.css'
import {useRef, useState} from 'preact/hooks'
import {Alert, Input} from 'reactstrap'
import {DlgModal} from './DlgModal'
import {formatBrNum} from './gutils'

function parseBrNums(text) {
  const valid = new Set()
  for (const match of text.matchAll(/\bBr(\d+)\b/gi)) {
    const number = Number(match[1])
    if (Number.isSafeInteger(number) && number > 0) valid.add(formatBrNum(number))
  }
  return [...valid]
}

export function DlgBrUpload(props) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')
  const [reading, setReading] = useState(false)
  const fileRead = useRef(0)

  function onClose() {
    fileRead.current++
    setText('')
    setMessage('')
    setReading(false)
  }

  async function onFileInput(e) {
    const file = e.currentTarget.files[0]
    e.currentTarget.value = ''
    if (!file) return

    const read = ++fileRead.current
    setReading(true)
    setText('')
    setMessage('')
    try {
      const text = await file.text()
      if (read !== fileRead.current) return
      const brains = parseBrNums(text)
      if (brains.length) setText(brains.join('\n'))
      else setMessage('No valid BrNum entries found.')
    } catch {
      if (read === fileRead.current) setMessage('Could not read the selected file.')
    } finally {
      if (read === fileRead.current) setReading(false)
    }
  }

  function onSubmit() {
    if (reading) return false
    const brains = parseBrNums(text)
    if (!brains.length) {
      setMessage(text.trim() ? 'No valid BrNum entries found.' : 'Enter a list of BrNums.')
      return false
    }
    if (props.onSubmit?.(brains) === 0) {
      setMessage('None of these BrNums are in the portal.')
      return false
    }
    return true
  }

  return (
    <DlgModal {...props} title="BrNum list" button="Apply list" buttonClose="Cancel"
      onSubmit={onSubmit} onClose={onClose} buttonEnable={() => !reading}>
      <p class="red-info-text">Applying a list clears the current filters.</p>
      <label for="fupload" class="app-file-upload app-btn brlist-file">
        <input id="fupload" type="file" accept=".csv,.txt,.tsv,.tab" onChange={onFileInput} />
        Upload file
      </label>
      <label for="brlst" class="d-block mt-1">Paste or edit BrNums</label>
      <Input id="brlst" type="textarea" rows="5" value={text} disabled={reading}
        placeholder="Br0763, Br0822"
        onInput={e => { setText(e.currentTarget.value); setMessage('') }} />
      {reading && <p role="status">Reading file...</p>}
      {message && <Alert className="mt-2 mb-0 app-alert" color="danger">{message}</Alert>}
    </DlgModal>
  )
}
