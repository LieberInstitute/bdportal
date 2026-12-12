import 'bootstrap/dist/css/bootstrap.min.css'
import { Button, Container, Form, FormGroup, Modal, ModalBody, ModalFooter } from 'reactstrap'
import { useId, useRef, useState } from 'preact/hooks'
import './ui.css'
import './DlgModal.css'

// keep the title bar and the close button in reach while dragging
function startDrag(event) {
  if (event.button !== 0 || event.target.closest('button')) return
  const header = event.currentTarget
  const dialog = header.closest('.modal-dialog')
  const { left, top, width } = dialog.getBoundingClientRect()
  const x = event.clientX - left
  const y = event.clientY - top
  const originX = left - (parseFloat(dialog.style.left) || 0)
  const originY = top - (parseFloat(dialog.style.top) || 0)
  header.setPointerCapture(event.pointerId)
  header.onpointermove = e => {
    const nx = Math.max(0, Math.min(window.innerWidth - width, e.clientX - x))
    const ny = Math.max(0, Math.min(window.innerHeight - header.offsetHeight, e.clientY - y))
    dialog.style.left = nx - originX + 'px'
    dialog.style.top = ny - originY + 'px'
  }
  header.onlostpointercapture = () => { header.onpointermove = null }
}

export function DlgModal(props) {
  const titleId = useId()
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const enabled = !pending && (!props.buttonEnable || props.buttonEnable())
  const close = () => { if (!submitting.current) props.toggle() }

  // use a single submit path for Enter and the action button
  async function submit(event) {
    event.preventDefault()
    if (!enabled || submitting.current || !props.button) return
    submitting.current = true
    setPending(true)
    try {
      props.buttonAction?.(event)
      if (!props.onSubmit || await props.onSubmit(event)) props.toggle()
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <Modal id="dlgModal" labelledBy={titleId} fade={false} backdrop="static"
      isOpen={props.isOpen} toggle={close} onOpened={props.onShow} onClosed={props.onClose}
      style={props.width ? { maxWidth: props.width } : undefined}>
      <div class="mdlg-header noselect" onPointerDown={startDrag}>
        <h2 id={titleId} class="mdlg-title">{props.title}</h2>
        <button type="button" class="mdlg-dismiss" aria-label="Dismiss dialog"
          disabled={pending} onClick={close}>&times;</button>
      </div>
      <Form onSubmit={submit}>
        <ModalBody className="mb-0 pb-1 app-bg"><Container fluid>
          <FormGroup>{props.children}</FormGroup>
        </Container></ModalBody>
        <ModalFooter className="justify-content-center app-bg">
          {props.button && <Button type="submit" className="app-btn" disabled={!enabled}>
            {props.button}
          </Button>}
          <Button type="button" color="secondary" disabled={pending} onClick={close}>
            {props.buttonClose || 'Close'}
          </Button>
        </ModalFooter>
      </Form>
    </Modal>
  )
}
