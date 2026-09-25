import { createRoot } from 'react-dom/client'
import { PAYLOAD_ID, readPayload } from '../record/payload.ts'
import { buildView } from '../view/model.ts'
import { WalkdownPage } from './page.tsx'

/*
 * The built page's entry: read the record and hunks `build` embedded, build the view
 * here, and mount the page. Nothing is rendered ahead of time, so a page built today
 * draws with whatever renderer it is later republished with.
 */
function mount(): void {
  const root = document.getElementById('walkdown')
  const embedded = document.getElementById(PAYLOAD_ID)
  if (root === null || embedded === null) throw new Error('walkdown: this page has no record')
  const raw: unknown = JSON.parse(embedded.textContent)
  const payload = readPayload(raw)
  if (payload === null) {
    root.textContent = 'walkdown: the record embedded in this page is not one this page reads.'
    return
  }
  createRoot(root).render(<WalkdownPage view={buildView(payload.record, payload.hunks)} />)
}

mount()
