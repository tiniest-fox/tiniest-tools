// # The bar along the bottom
//
// Where a phone goes from any list: the places the desk keeps in its spine.

import './phone.css'
import { useCallback, useState } from 'react'
import { Icon, type IconName } from '@tiniestfox/kit/ui/icons'
import { openHref, type Worktree } from '../../lib/worktrees'
import { Sheet } from './Sheet'

/** Somewhere the bar goes. One with nothing in it is not handed in. */
export type Place = {
  id: 'studies' | 'proofs' | 'components'
  name: string
  icon: IconName
  /** Drawn as a badge. Only proofs have one, for the reason the spine gives. */
  count?: number
  onGo: () => void
}

/**
 * The bar along the bottom of every screen that lists something: the desk spine's
 * destinations, where a thumb is.
 *
 * Not on an open design, proof or component, which need the height and have Back. Not
 * drawn with nowhere to go either: one place and one checkout is no choice.
 */
export function PhoneBar({
  places,
  on,
  worktrees,
}: {
  places: Place[]
  on: Place['id']
  worktrees: Worktree[]
}) {
  const [choosing, setChoosing] = useState(false)
  const close = useCallback(() => setChoosing(false), [])
  const checkouts = worktrees.length > 1
  if (places.length < 2 && !checkouts) return null
  return (
    <>
      <nav className="at-phone__bar" aria-label="Places">
        {places.map((place) => (
          <button
            type="button"
            key={place.id}
            aria-current={place.id === on ? 'page' : undefined}
            aria-label={place.count === undefined ? undefined : `${place.name} · ${place.count}`}
            onClick={place.onGo}
          >
            <span className="at-phone__glyph">
              <Icon name={place.icon} size={20} />
              {place.count !== undefined && <span className="at-phone__badge">{place.count}</span>}
            </span>
            {place.name}
          </button>
        ))}
        {checkouts && (
          <button type="button" aria-haspopup="dialog" onClick={() => setChoosing(true)}>
            <span className="at-phone__glyph">
              <Icon name="worktree" size={20} />
            </span>
            Checkout
          </button>
        )}
      </nav>
      {choosing && (
        <Sheet label="Checkouts" onClose={close}>
          {worktrees.map((worktree) => (
            <Checkout key={worktree.root} worktree={worktree} onClose={close} />
          ))}
        </Sheet>
      )}
    </>
  )
}

/**
 * One checkout: a link to its gallery in a new tab, or the one you are in.
 *
 * A real link, as on the desk, since another checkout's gallery is another origin.
 */
function Checkout({ worktree, onClose }: { worktree: Worktree; onClose: () => void }) {
  const { branch, current, proofs, url, root } = worktree
  const name = <span className="at-phone__rowName">{branch}</span>
  if (current) {
    return (
      <button type="button" className="at-phone__row" aria-current="true" onClick={onClose}>
        <Icon name="worktree" size={18} />
        {name}
        <Icon name="check" size={16} />
      </button>
    )
  }
  const notes = [
    url === null ? 'starts when opened' : 'running',
    ...(proofs > 0 ? [`${proofs} proof${proofs === 1 ? '' : 's'}`] : []),
  ]
  return (
    <a
      className="at-phone__row"
      href={openHref(root)}
      target="_blank"
      rel="noreferrer"
      onClick={onClose}
    >
      <Icon name="worktree" size={18} />
      {name}
      <span className="at-phone__rowNote">{notes.join(' · ')}</span>
    </a>
  )
}
