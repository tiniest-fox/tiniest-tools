import { gate } from '@tiniestfox/kit/ui/gate'
import { isSealed } from '@tiniestfox/kit/ui/sealed'
import { createRoot } from 'react-dom/client'
import { EMBED_ID, EMBED_SEALED, type Embedded, readEmbedded } from '../record/embed.ts'
import { buildView } from '../view/model.ts'
import { SyntaxRuns, TextRuns } from './code.tsx'
import { FenceColour } from './markdown.tsx'
import { MARK } from './mark.ts'
import { WalkdownPage } from './page.tsx'

/*
 * The built page's entry: read the record and hunks `build` embedded, build the view
 * here, and mount the page. Nothing is rendered ahead of time, so a page built today
 * draws with whatever renderer it is later rebuilt with.
 *
 * A sealed page holds the record's ciphertext instead, and nothing mounts until the kit's
 * gate has opened it: the page routes on its hash as it first renders, so a claim link
 * followed to a sealed page lands on its claim once it is unlocked.
 */

const NOT_A_RECORD = 'the record embedded in this page is not one this page reads'

function mount(root: HTMLElement, embedded: Embedded): void {
  createRoot(root).render(
    <SyntaxRuns value={embedded.syntax ?? {}}>
      <TextRuns value={embedded.texts ?? {}}>
        <FenceColour value={embedded.fences ?? {}}>
          <WalkdownPage
            view={buildView(
              embedded.record,
              embedded.hunks,
              embedded.payloads,
              embedded.files,
              embedded,
            )}
          />
        </FenceColour>
      </TextRuns>
    </SyntaxRuns>,
  )
}

function start(): void {
  const root = document.getElementById('walkdown')
  const element = document.getElementById(EMBED_ID)
  if (root === null || element === null) throw new Error('walkdown: this page has no record')
  const raw: unknown = JSON.parse(element.textContent)

  if (element.hasAttribute(EMBED_SEALED)) {
    if (!isSealed(raw))
      throw new Error('walkdown: this page is sealed and its seal is not one this page reads')
    gate({
      sealed: raw,
      name: 'walkdown',
      mark: MARK,
      vault: 'walkdown',
      open: (plain) => {
        const embedded = readEmbedded(JSON.parse(plain))
        // Thrown, so the gate reports it: the password was right and the record is not.
        if (embedded === null) throw new TypeError(NOT_A_RECORD)
        document.title = embedded.record.title
        mount(root, embedded)
      },
    })
    return
  }

  const embedded = readEmbedded(raw)
  if (embedded === null) {
    root.textContent = `walkdown: ${NOT_A_RECORD}.`
    return
  }
  mount(root, embedded)
}

start()
