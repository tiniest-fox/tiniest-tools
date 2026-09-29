import { createRoot } from 'react-dom/client'
import { EMBED_ID, readEmbedded } from '../record/embed.ts'
import { buildView } from '../view/model.ts'
import { SyntaxRuns } from './code.tsx'
import { WalkdownPage } from './page.tsx'

/*
 * The built page's entry: read the record and hunks `build` embedded, build the view
 * here, and mount the page. Nothing is rendered ahead of time, so a page built today
 * draws with whatever renderer it is later republished with.
 */
function mount(): void {
  const root = document.getElementById('walkdown')
  const element = document.getElementById(EMBED_ID)
  if (root === null || element === null) throw new Error('walkdown: this page has no record')
  const raw: unknown = JSON.parse(element.textContent)
  const embedded = readEmbedded(raw)
  if (embedded === null) {
    root.textContent = 'walkdown: the record embedded in this page is not one this page reads.'
    return
  }
  createRoot(root).render(
    <SyntaxRuns value={embedded.syntax ?? {}}>
      <WalkdownPage
        view={buildView(embedded.record, embedded.hunks, embedded.payloads, embedded.files)}
      />
    </SyntaxRuns>,
  )
}

mount()
