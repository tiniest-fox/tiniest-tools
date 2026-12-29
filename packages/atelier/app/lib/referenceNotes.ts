// # Notes on a reference
//
// The pins being left on references' pictures, and writing them. They reach `notes.md` through
// the routes a design's pins use and are read in the same panel. What differs is what a pin
// holds: a picture has no elements to name, so it keeps a point, and the commands say where on
// the picture that is.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { isObject } from '@tiniestfox/kit/json'
import {
  placeOf,
  referenceId,
  spotOf,
  type InspirationSet,
  type Reference,
  type Spot,
} from './inspiration'
import { markAddressed } from './notes'
import type { PinNamed } from './pin'
import { loadPass, REFERENCE_PASS, storePass } from './state'

/** A pin with its words, not written yet. */
type Waiting = { key: string; on: string; spot: Spot; words: string }

/** What the Notes panel shows a place on a picture as. */
const named = (spot: Spot): PinNamed => ({ element: placeOf(spot), text: null })

/** One reference's notes, and the pins being left on it. */
export type ReferenceNotes = {
  /** Where each open note and unwritten pin is, to mark on the picture. */
  marks: Array<{ key: string; spot: Spot }>
  /** The point waiting for its words, or null. */
  draft: PinNamed | null
  pending: { key: string; words: string; pin: PinNamed }[]
  /** How many are still asking for something. */
  outstanding: number
  busy: boolean
  pin: (spot: Spot) => void
  commit: (words: string) => void
  discard: () => void
  drop: (key: string) => void
  toggle: (index: number, addressed: boolean) => void
  copy: () => void
  write: () => void
}

/** Appends pins to a reference's notes, throwing the server's reason when it refuses. */
async function writePins(pins: readonly Waiting[]): Promise<void> {
  const res = await fetch('/__atelier/note', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      lines: pins.map(({ on, words, spot }) => ({ designId: on, text: words, anchor: { spot } })),
    }),
  })
  const body: unknown = await res.json()
  if (isObject(body) && body['ok'] === true) return
  const reason = isObject(body) ? body['error'] : null
  throw new Error(typeof reason === 'string' ? reason : 'the notes were not written')
}

/** One note as a line, with where on the picture it is. */
const bullet = (words: string, spot: Spot | null): string =>
  spot === null ? `- ${words}` : `- ${words} (${placeOf(spot)})`

/** The outstanding notes as text for an agent, each saying where on the picture it is. */
function handoff(
  study: string,
  { n, name, notes }: Reference,
  waiting: readonly Waiting[],
): string {
  const items = [
    ...waiting.map(({ words, spot }) => bullet(words, spot)),
    ...notes
      .filter(({ addressed }) => addressed === null)
      .map((one) => bullet(one.text, spotOf(one))),
  ]
  const count = items.length === 1 ? 'There is 1 note' : `There are ${items.length} notes`
  return [
    `${count} outstanding on reference ${n}, ${name}, in ${study}.` +
      ` \`atelier inspiration read ${study}\` has its picture.`,
    '',
    ...items,
  ].join('\n')
}

/**
 * The pins being left across a study's references, and the notes of the one that is open.
 *
 * Kept for the tab until they are written, like a design's: the page reloads when the first
 * round of a study is made, and that must not lose anybody's words.
 */
export function useReferenceNotes(
  study: string | null,
  open: Reference | null,
  { references, reload }: Pick<InspirationSet, 'references' | 'reload'>,
  say: (words: string, tone?: 'done' | 'error') => void,
): ReferenceNotes & { counts: (reference: Reference) => number } {
  const [waiting, setWaiting] = useState(() => loadPass<Waiting>(REFERENCE_PASS))
  const [draft, setDraft] = useState<{ on: string; spot: Spot } | null>(null)
  const [busy, setBusy] = useState(false)
  const on = study === null || open === null ? null : referenceId(study, open.n)

  useEffect(() => {
    storePass(waiting, REFERENCE_PASS)
    if (waiting.length === 0) return undefined
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [waiting])

  // A pin left half way is not carried to the next reference, where it would mark another place.
  useEffect(() => setDraft(null), [on])

  // The agent may remove a reference while words for it are waiting, and they have nowhere to go.
  useEffect(() => {
    if (study === null || references === null) return
    const here = new Set(references.map(({ n }) => referenceId(study, n)))
    const lost = waiting.filter((one) => one.on.startsWith(`${study}/`) && !here.has(one.on))
    if (lost.length === 0) return
    setWaiting((all) => all.filter((one) => !lost.includes(one)))
    say(`That reference was removed. Not written: “${lost[0]?.words ?? ''}”`, 'error')
  }, [study, references, waiting, say])

  const mine = useMemo(() => waiting.filter((one) => one.on === on), [waiting, on])
  const here = draft !== null && draft.on === on ? draft.spot : null
  const notes = open?.notes.filter(({ addressed }) => addressed === null) ?? []

  const counts = useCallback(
    ({ n, notes: all }: Reference): number =>
      all.filter(({ addressed }) => addressed === null).length +
      (study === null ? 0 : waiting.filter((one) => one.on === referenceId(study, n)).length),
    [study, waiting],
  )

  return {
    counts,
    marks: [
      ...notes.flatMap((note) => {
        const spot = spotOf(note)
        return spot === null ? [] : [{ key: `n${note.index}`, spot }]
      }),
      ...mine.map(({ key, spot }) => ({ key, spot })),
      ...(here === null ? [] : [{ key: 'draft', spot: here }]),
    ],
    draft: here === null ? null : named(here),
    pending: mine.map(({ key, words, spot }) => ({ key, words, pin: named(spot) })),
    outstanding: notes.length + mine.length,
    busy,
    pin: (spot) => {
      if (on !== null) setDraft({ on, spot })
    },
    commit: (words) => {
      if (draft === null) return
      const key = `${draft.on}:${draft.spot.x},${draft.spot.y}:${Date.now()}`
      setWaiting((all) => [...all, { key, ...draft, words }])
      setDraft(null)
    },
    discard: () => setDraft(null),
    drop: (key) => setWaiting((all) => all.filter((one) => one.key !== key)),
    toggle: (index, addressed) => {
      if (on !== null) void markAddressed(on, index, addressed).then(reload)
    },
    copy: () => {
      if (study === null || open === null) return
      navigator.clipboard.writeText(handoff(study, open, mine)).then(
        () => say('Copied the notes on this reference'),
        () => say('Clipboard blocked — nothing was copied', 'error'),
      )
    },
    write: () => {
      setBusy(true)
      writePins(mine)
        .then(() => {
          setWaiting((all) => all.filter((one) => !mine.includes(one)))
          reload()
          say(`Wrote ${mine.length === 1 ? '1 note' : `${mine.length} notes`} to notes.md`)
        })
        .catch((err: unknown) =>
          say(err instanceof Error ? err.message : 'the notes were not written', 'error'),
        )
        .finally(() => setBusy(false))
    },
  }
}
