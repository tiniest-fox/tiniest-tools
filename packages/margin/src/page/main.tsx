import { gate } from '@tiniestfox/kit/ui/gate'
import { isSealed } from '@tiniestfox/kit/ui/sealed'
import { createRoot } from 'react-dom/client'
import { PUBLISHED_ID, PUBLISHED_SEALED, type Published } from '../record/model.ts'
import { isPublished } from './api.ts'
import { App, ReviewPage } from './app.tsx'
import { MARK } from './mark.ts'

/*
 * The page's entry. Served by `review`, its shell holds one #root and the run's token, and
 * the page asks the server for the rest. Built by `publish`, it holds the review itself in
 * one JSON element, sealed: nothing mounts until the kit's gate has opened it with the head's
 * SHA, and what mounts is read-only.
 */

const NOT_A_REVIEW = 'the review embedded in this page is not one this page reads'

function mountPublished(root: HTMLElement, published: Published): void {
  document.title = `#${published.review.pr.number} ${published.review.title} · margin`
  createRoot(root).render(<ReviewPage review={published.review} published={published.at} />)
}

function start(): void {
  const root = document.getElementById('root')
  if (root === null) return
  const element = document.getElementById(PUBLISHED_ID)
  if (element === null) {
    createRoot(root).render(<App />)
    return
  }
  const raw: unknown = JSON.parse(element.textContent)
  if (!element.hasAttribute(PUBLISHED_SEALED)) {
    if (!isPublished(raw)) throw new Error(`margin: ${NOT_A_REVIEW}`)
    mountPublished(root, raw)
    return
  }
  if (!isSealed(raw))
    throw new Error('margin: this page is sealed and its seal is not one this page reads')
  gate({
    sealed: raw,
    name: 'margin',
    mark: MARK,
    vault: 'margin',
    open: (plain) => {
      const published: unknown = JSON.parse(plain)
      // Thrown, so the gate reports it: the password was right and the review is not.
      if (!isPublished(published)) throw new TypeError(NOT_A_REVIEW)
      mountPublished(root, published)
    },
  })
}

start()
