// # Notes on a reference
//
// The notes being left on references, and writing them. They reach `notes.md` through the
// routes a design's pins use and are read in the same panel. What differs is what a pin holds:
// a picture has no elements to name, so it keeps a point, and the commands say where on the
// picture that is.
//
// **Words are only lost by being thrown away.** The agent may replace a picture or remove a
// reference while something is being typed about it, and the person may step to the next one
// half way through. Each leaves the words here, saying what became of their place.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { isObject } from '@tiniestfox/kit/json'
import { exported } from './exported'
import {
  placeOf,
  referenceId,
  spotOf,
  type InspirationSet,
  type Reference,
  type Spot,
} from './inspiration'
import { markAddressed, type Note } from './notes'
import type { PinNamed } from './pin'
import { loadPass, REFERENCE_PASS, storePass } from './state'

// ## What is being left

/** Words on a reference that are not in its file yet. */
type Left = {
  key: string
  /** The reference, as its notes are addressed. */
  on: string
  /** What the reference is called, for when it is no longer there to ask. */
  name: string
  /** Where it was pinned, or null for a note on the whole reference. */
  spot: Spot | null
  /** The address of the picture it was pinned on, which is another once that is replaced. */
  picture: string | null
  words: string
  /** Still being typed. A reference has one of these at most. */
  draft: boolean
  /** Its reference was removed. */
  gone: boolean
}

/** A note being typed, as the panel's composer draws it. */
export type Drafted = PinNamed & {
  words: string
  /** Which place it is for, so a new one asks for the keyboard. Empty when nothing was clicked. */
  aim: string
}

/** How many notes on a reference are in its file and open, and how many are not in it yet. */
export type Counts = { written: number; unwritten: number }

/** Words whose reference was removed, for the person to keep or throw away. */
export type Stranded = { key: string; from: string; words: string }

/** Whether the picture somebody pinned has since been replaced, so the point means nothing. */
const moved = ({ spot, picture }: Left, reference: Reference | null): boolean =>
  spot !== null && picture !== (reference?.picture?.src ?? null)

/** Whether anything has been typed. */
const said = ({ words }: Left): boolean => words.trim() !== ''

/** What the Notes panel shows a place on a picture as. */
const named = (spot: Spot | null): PinNamed => ({
  element: spot === null ? 'the whole reference' : placeOf(spot),
  text: null,
})

/** The composer for what is being typed, or an empty one where there is no picture to click. */
function drafted(draft: Left | undefined, open: Reference | null): Drafted | null {
  if (draft === undefined) {
    if (open === null || open.picture !== null) return null
    return { ...named(null), words: '', aim: '' }
  }
  const { spot, words } = draft
  return {
    ...(moved(draft, open)
      ? { element: 'the picture was replaced: click where this belongs now', text: null }
      : named(spot)),
    words,
    aim: spot === null ? '' : `${spot.x},${spot.y}`,
  }
}

/** Where to mark an open picture: its written notes, and what is being left on it. */
const marksOn = (open: Reference | null, notes: readonly Note[], mine: readonly Left[]) => [
  ...notes.flatMap((note) => {
    const spot = spotOf(note)
    return spot === null ? [] : [{ key: `n${note.index}`, spot }]
  }),
  ...mine.flatMap((one) =>
    one.spot === null || moved(one, open) ? [] : [{ key: one.key, spot: one.spot }],
  ),
]

/** One reference's notes, and the ones being left on it. */
export type ReferenceNotes = {
  /** Where each open note and unwritten pin is, to mark on the picture. */
  marks: Array<{ key: string; spot: Spot }>
  /** What is being typed, or null while nothing is. */
  draft: Drafted | null
  pending: { key: string; words: string; pin: PinNamed; lost: string | null }[]
  /** How many are still asking for something. */
  outstanding: number
  busy: boolean
  pin: (spot: Spot) => void
  type: (words: string) => void
  commit: (words: string) => void
  discard: () => void
  drop: (key: string) => void
  toggle: (index: number, addressed: boolean) => void
  copy: () => void
  write: () => void
}

// ## Writing them

/**
 * Appends notes to a reference's own, throwing the server's reason when it refuses.
 *
 * A pin goes with the picture it was made on. This page may not have heard yet that the picture
 * was replaced, and the server refuses a pin on one that is no longer there.
 */
async function writeLeft(notes: readonly Left[], open: Reference): Promise<void> {
  const res = await fetch('/__atelier/note', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      lines: notes.map((one) => ({
        designId: one.on,
        text: one.words,
        ...(one.spot === null || moved(one, open)
          ? {}
          : { anchor: { spot: one.spot }, picture: one.picture }),
      })),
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
function handoff(study: string, open: Reference, pending: readonly Left[]): string {
  const { n, name, notes } = open
  const items = [
    ...pending.map((one) => bullet(one.words, moved(one, open) ? null : one.spot)),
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

// ## The pass

/**
 * Whether the reference a note is on has been removed, or null when this page cannot tell.
 *
 * A study that lost its last reference has no set to ask for, so the manifest answers for it.
 */
function isGone(
  { on }: Left,
  study: string | null,
  references: Reference[] | null,
  gathered: ReadonlySet<string>,
): boolean | null {
  const home = on.replace(/\/inspiration\/\d+$/, '')
  if (!gathered.has(home)) return true
  if (home !== study || references === null) return null
  return !references.some(({ n }) => referenceId(home, n) === on)
}

/** Marks the notes whose reference went, or came back, leaving the list alone if none did. */
function settled(all: Left[], goneNow: (one: Left) => boolean | null): Left[] {
  const next = all.map((one) => {
    const gone = goneNow(one) ?? one.gone
    return gone === one.gone ? one : { ...one, gone }
  })
  return next.every((one, i) => one === all[i]) ? all : next
}

/** The list itself: kept for the tab, and told when the person steps on or a reference goes. */
function useLeft(
  study: string | null,
  on: string | null,
  references: Reference[] | null,
  gathered: ReadonlySet<string>,
) {
  const [left, setLeft] = useState(() => (exported === null ? loadPass<Left>(REFERENCE_PASS) : []))

  useEffect(() => {
    const kept = left.filter(said)
    storePass(kept, REFERENCE_PASS)
    if (kept.length === 0) return undefined
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [left])

  // A place clicked and nothing typed is nothing to come back to.
  useEffect(() => setLeft((all) => all.filter((one) => !one.draft || said(one))), [on])

  useEffect(() => {
    setLeft((all) => settled(all, (one) => isGone(one, study, references, gathered)))
  }, [study, references, gathered])

  return [left, setLeft] as const
}

/**
 * The notes being left across every study's references, and those of the one that is open.
 *
 * Kept for the tab until they are written, like a design's: the page reloads when the first
 * round of a study is made, and that must not lose anybody's words.
 */
export function useReferenceNotes(
  study: string | null,
  open: Reference | null,
  { references, reload }: Pick<InspirationSet, 'references' | 'reload'>,
  /** Every study that has references. */
  gathered: ReadonlySet<string>,
  say: (words: string, tone?: 'done' | 'error') => void,
): ReferenceNotes & {
  counts: (reference: Reference) => Counts
  stranded: Stranded[]
} {
  const [busy, setBusy] = useState(false)
  const on = study === null || open === null ? null : referenceId(study, open.n)
  const [left, setLeft] = useLeft(study, on, references, gathered)

  const mine = useMemo(() => left.filter((one) => one.on === on), [left, on])
  const pending = mine.filter(({ draft }) => !draft)
  const draft = mine.find((one) => one.draft)
  const notes = open?.notes.filter(({ addressed }) => addressed === null) ?? []

  const counts = useCallback(
    ({ n, notes: all }: Reference): Counts => ({
      written: all.filter(({ addressed }) => addressed === null).length,
      unwritten: left.filter(
        (one) => study !== null && one.on === referenceId(study, n) && said(one),
      ).length,
    }),
    [study, left],
  )

  /** Changes the note being typed on the open reference, starting it if there is none. */
  const draw = (change: Partial<Left>): void => {
    if (on === null || open === null) return
    const fresh: Left = {
      key: `${on}:${Date.now()}`,
      on,
      name: open.name,
      spot: null,
      picture: null,
      words: '',
      draft: true,
      gone: false,
    }
    setLeft((all) => {
      const was = all.find((one) => one.on === on && one.draft)
      return [...all.filter((one) => one !== was), { ...(was ?? fresh), ...change }]
    })
  }

  return {
    counts,
    stranded: left
      .filter((one) => one.gone && said(one))
      .map(({ key, on: id, name, words }) => ({
        key,
        from: `reference ${id.replace(/^.*\//, '')}, ${name}`,
        words,
      })),
    marks: marksOn(open, notes, mine),
    draft: drafted(draft, open),
    pending: pending.map((one) => ({
      key: one.key,
      words: one.words,
      pin: named(moved(one, open) ? null : one.spot),
      lost: moved(one, open)
        ? 'the picture was replaced, so this has lost its place — pin it again, or write it without one'
        : null,
    })),
    outstanding: notes.length + mine.filter(said).length,
    busy,
    // The words stay when somebody clicks a better place for them.
    pin: (spot) => draw({ spot, picture: open?.picture?.src ?? null }),
    type: (words) => draw({ words }),
    commit: (words) => draw({ words, draft: false }),
    discard: () => setLeft((all) => all.filter((one) => one !== draft)),
    drop: (key) => setLeft((all) => all.filter((one) => one.key !== key)),
    toggle: (index, addressed) => {
      if (on !== null) void markAddressed(on, index, addressed).then(reload)
    },
    copy: () => {
      if (study === null || open === null) return
      navigator.clipboard.writeText(handoff(study, open, pending)).then(
        () => say('Copied the notes on this reference'),
        () => say('Clipboard blocked — nothing was copied', 'error'),
      )
    },
    write: () => {
      if (open === null) return
      const written = new Set(pending.map(({ key }) => key))
      setBusy(true)
      writeLeft(pending, open)
        .then(() => {
          setLeft((all) => all.filter(({ key }) => !written.has(key)))
          say(`Wrote ${written.size === 1 ? '1 note' : `${written.size} notes`} to notes.md`)
        })
        .catch((err: unknown) =>
          say(err instanceof Error ? err.message : 'the notes were not written', 'error'),
        )
        .finally(() => {
          setBusy(false)
          // After a refusal too: it is usually that this page is behind.
          reload()
        })
    },
  }
}
