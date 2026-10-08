import { gate } from '@tiniestfox/kit/ui/gate'
import { isSealed } from '@tiniestfox/kit/ui/sealed'
import { createRoot } from 'react-dom/client'
import {
  EMBED_ID,
  EMBED_INDEX,
  EMBED_LIVE,
  EMBED_SEALED,
  type Embedded,
  readEmbedded,
} from '../record/embed.ts'
import { readListing } from '../record/listing.ts'
import { EmbeddedPage, LivePage } from './live.tsx'
import { MARK } from './mark.ts'
import { RecordsPage } from './records.tsx'

/*
 * The built page's entry: read the record and hunks `build` embedded, build the view
 * here, and mount the page. Nothing is rendered ahead of time, so a page built today
 * draws with whatever renderer it is later rebuilt with.
 *
 * A sealed page holds the record's ciphertext instead, and nothing mounts until the kit's
 * gate has opened it: the page routes on its hash as it first renders, so a claim link
 * followed to a sealed page lands on its claim once it is unlocked.
 *
 * A page `walkdown serve` serves is marked live, and follows the server's rebuilds
 * (`live.tsx`). A built page carries that code and never runs it. The index `serve` serves
 * over a folder of records is marked as one, and holds a listing rather than a record.
 */

const NOT_A_RECORD = 'the record embedded in this page is not one this page reads'

function mount(root: HTMLElement, embedded: Embedded): void {
  createRoot(root).render(<EmbeddedPage embedded={embedded} />)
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

  if (element.hasAttribute(EMBED_INDEX)) {
    const listing = readListing(raw)
    if (listing === null) {
      root.textContent = 'walkdown: the listing embedded in this page is not one this page reads.'
      return
    }
    createRoot(root).render(<RecordsPage listing={listing} />)
    return
  }

  if (element.hasAttribute(EMBED_LIVE)) {
    // `null` until a version of the record has passed `check`.
    const initial = raw === null ? null : readEmbedded(raw)
    if (raw !== null && initial === null) {
      root.textContent = `walkdown: ${NOT_A_RECORD}.`
      return
    }
    createRoot(root).render(<LivePage initial={initial} />)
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
