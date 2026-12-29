// # What the inspiration screens are made of
//
// The pieces the desk and the phone both draw: approving, a reference's source, its picture,
// and adding one's own.

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { hostOf, lineOf, type Reference, type Spot } from '../../lib/inspiration'
import './inspiration.css'

// ## Approving

/**
 * The one thing done to a reference. Pressing it again takes the approval back.
 *
 * There is no way to reject one: an unapproved reference is only not used, and says nothing
 * about whether it was liked.
 */
export function Approve({
  reference,
  onApprove,
  float = false,
}: {
  reference: Reference
  onApprove: (n: number, approved: boolean) => void
  /** Over the picture rather than in a row, on a phone. */
  float?: boolean
}) {
  const on = reference.approved !== null
  return (
    <button
      type="button"
      className="at-approve"
      data-float={float || undefined}
      aria-pressed={on}
      aria-label={`${on ? 'Approved' : 'Approve'}: ${reference.name}`}
      title={on ? 'Press again to take it back' : undefined}
      onClick={(event) => {
        // The cell under it opens the reference.
        event.stopPropagation()
        onApprove(reference.n, !on)
      }}
    >
      {on && <Icon name="check" size={14} />}
      {on ? 'Approved' : 'Approve'}
    </button>
  )
}

/**
 * Said of an approval the agent recorded, from what the person told it.
 *
 * It is a claim about the person, so it is always marked where they can see it and undo it.
 */
export function ByAgent({ reference }: { reference: Reference }) {
  if (reference.approved?.by !== 'agent') return null
  return (
    <span
      className="at-byagent"
      title="The agent recorded this from what you told it. Press Approved to take it back."
    >
      approved via the agent
    </span>
  )
}

// ## Where it came from

/** The site it came from, as a link, or that the person added it. */
export function Source({ reference }: { reference: Reference }) {
  const host = hostOf(reference.url)
  if (host === null || reference.url === null) {
    return (
      <span className="at-source">{reference.addedBy === 'you' ? 'added by you' : 'no link'}</span>
    )
  }
  return (
    <a
      className="at-source"
      href={reference.url}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => event.stopPropagation()}
    >
      {host}
    </a>
  )
}

/** What stands where a picture would, with the way to the page itself. */
function NoPicture({ reference }: { reference: Reference }) {
  const host = hostOf(reference.url)
  const why = (reference.problem ?? '').trim().replace(/\.$/, '')
  return (
    <div className="at-nopicture">
      <span>No picture. {why !== '' && why !== 'no picture' && sentence(why)}</span>
      {host !== null && reference.url !== null && (
        <a
          href={reference.url}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          Open {host}
        </a>
      )}
    </div>
  )
}

/** A reason as the commands store it, made to stand as a sentence. */
const sentence = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`

// ## Its picture

/** The top of a reference's picture, filling whatever it is put in. */
export function Preview({ reference }: { reference: Reference }) {
  const { picture } = reference
  if (picture === null) return <NoPicture reference={reference} />
  return <img src={picture.src} alt="" loading="lazy" decoding="async" draggable={false} />
}

/** A fraction held to the picture, since a click can land on its very edge. */
const within = (n: number): number => Math.min(1, Math.max(0, n))

/**
 * The whole picture, opened where the line is about, with its pins.
 *
 * Keyed by the reference where it is used, so each one opens at its own place.
 */
export function Whole({
  reference,
  marks,
  onPin,
}: {
  reference: Reference
  marks: ReadonlyArray<{ key: string; spot: Spot }>
  /** Takes a click as a pin, or null while clicks are not pins. */
  onPin: ((spot: Spot) => void) | null
}) {
  const view = useRef<HTMLDivElement>(null)
  const { picture, at } = reference
  useLayoutEffect(() => {
    const el = view.current
    // A little above the place, so what it belongs to is in view as well.
    if (el !== null) el.scrollTop = Math.max(0, (at ?? 0) * el.scrollHeight - 24)
    // Only as it opens: the set is read again on every change, and must not move the page.
    // oxlint-disable-next-line react/exhaustive-deps -- where it opens, not where it is kept
  }, [])
  if (picture === null) return <NoPicture reference={reference} />

  const place = (event: MouseEvent<HTMLDivElement>): void => {
    if (onPin === null) return
    const box = event.currentTarget.getBoundingClientRect()
    onPin({
      x: within((event.clientX - box.left) / box.width),
      y: within((event.clientY - box.top) / box.height),
    })
  }
  return (
    <div className="at-whole" ref={view}>
      <div
        className="at-whole__page"
        data-pinning={onPin === null ? undefined : ''}
        // Never drawn larger than it is: a small picture blown up is not what was chosen.
        style={{ maxWidth: picture.width }}
        onClick={place}
      >
        <img
          src={picture.src}
          width={picture.width}
          height={picture.height}
          alt={`${reference.name}, whole`}
          draggable={false}
        />
        {marks.map(({ key, spot }) => (
          <span
            key={key}
            className="at-pin__mark"
            style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }}
          >
            <Icon name="pin" size={26} />
          </span>
        ))}
      </div>
    </div>
  )
}

/** What a reference is, over its notes: its name, the line, its source, who approved it. */
export function About({ reference, named = true }: { reference: Reference; named?: boolean }) {
  return (
    <div className="at-about">
      {named && <b>{reference.name}</b>}
      <p>{lineOf(reference)}</p>
      <p className="at-about__from">
        <Source reference={reference} />
        <ByAgent reference={reference} />
      </p>
    </div>
  )
}

// ## Adding one's own

/** The kinds a reference keeps. An SVG is not one: it can carry a script. */
const KINDS = 'image/png,image/jpeg,image/webp,image/gif'

/** The button that chooses pictures to add. */
export function AddYourOwn({
  onAdd,
  phone = false,
}: {
  onAdd: (files: File[]) => void
  phone?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        className="at-addown"
        data-phone={phone || undefined}
        onClick={() => input.current?.click()}
      >
        Add your own
        {!phone && <span>Choose a picture, or paste or drop one anywhere</span>}
      </button>
      <input
        ref={input}
        type="file"
        accept={KINDS}
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          // Emptied, or choosing the same file twice says nothing.
          event.target.value = ''
          if (files.length > 0) onAdd(files)
        }}
      />
    </>
  )
}

/** The pictures in what was pasted or dropped. */
const picturesIn = (held: DataTransfer | null): File[] =>
  [...(held?.files ?? [])].filter(({ type }) => type.startsWith('image/'))

/** Whether a drag carries files, which is all a page is told before the drop. */
const hasFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') === true

/**
 * Takes a picture pasted or dropped anywhere in the window, and covers the screen to say so.
 *
 * On the window, since "anywhere" includes the header, and a file dropped on a page that does
 * not take it replaces the page.
 */
export function DropAnywhere({ onAdd }: { onAdd: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  const latest = useRef(onAdd)
  latest.current = onAdd
  useEffect(() => {
    const paste = (event: ClipboardEvent): void => {
      // Pasting into a note is writing.
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return
      const files = picturesIn(event.clipboardData)
      if (files.length === 0) return
      event.preventDefault()
      latest.current(files)
    }
    const drag = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setOver(true)
    }
    // Leaving the window has nothing it is leaving for; between two elements has.
    const leave = (event: DragEvent): void => {
      if (event.relatedTarget === null) setOver(false)
    }
    const drop = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setOver(false)
      const files = picturesIn(event.dataTransfer)
      if (files.length > 0) latest.current(files)
    }
    window.addEventListener('paste', paste)
    window.addEventListener('dragover', drag)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('paste', paste)
      window.removeEventListener('dragover', drag)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])
  return over ? <div className="at-drop">Drop to add it, already approved</div> : null
}
