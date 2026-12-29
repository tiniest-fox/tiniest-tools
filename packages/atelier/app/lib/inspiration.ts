// # Inspiration, in the chrome
//
// A study's references as the dev server lists them, kept current while they are on screen,
// and what the person does to one: approve it, or add a picture of their own.
// `src/vite/inspirationRoutes.ts` is the half that answers.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ManifestStudy } from 'virtual:atelier-manifest'
import { isObject } from '@tiniestfox/kit/json'
import { exported } from './exported'
import { parseNote, type Note } from './notes'

// ## What a reference is

/** A point on a picture, as fractions of its width and height from the top left. */
export type Spot = { x: number; y: number }

/** One reference, as the screens draw it. */
export type Reference = {
  /** Its number, which stays its own whatever is removed: "I like 2 and 5" is said by it. */
  n: number
  name: string
  url: string | null
  /** What to look at, in the agent's words. Null for a picture the person added. */
  line: string | null
  addedBy: 'you' | 'agent'
  /** How far down the picture the line is about, from 0 to 1. Null for the top. */
  at: number | null
  picture: { src: string; width: number; height: number } | null
  /** Why there is no picture. */
  problem: string | null
  /** Who recorded the approval that stands, or null while there is none. */
  approved: { by: 'you' | 'agent' } | null
  notes: Note[]
}

/** The id notes on a reference are written under, as `atelier note` names it. */
export const referenceId = (study: string, n: number): string => `${study}/inspiration/${n}`

/** The site a link goes to, or null for a link that is not a web page's. */
export function hostOf(url: string | null): string | null {
  if (url === null) return null
  try {
    const { protocol, host } = new URL(url)
    return protocol === 'https:' || protocol === 'http:' ? host.replace(/^www\./, '') : null
  } catch {
    return null
  }
}

/** What to look at, or what to do about one the person added without saying. */
export const lineOf = ({ line, addedBy }: Reference): string =>
  line ??
  (addedBy === 'you'
    ? 'Added by you. Pin a note to say what to take from it.'
    : 'The agent wrote no line for this one.')

/** Where a written note was pinned, or null for one about the whole reference. */
export function spotOf({ anchor }: Note): Spot | null {
  const held: unknown = anchor
  const spot = isObject(held) ? held['spot'] : null
  if (!isObject(spot)) return null
  const { x, y } = spot
  return typeof x === 'number' && typeof y === 'number' ? { x, y } : null
}

/** A place on a picture, in the words the Notes panel shows it by. */
export const placeOf = ({ x, y }: Spot): string =>
  `${Math.round(y * 100)}% down, ${Math.round(x * 100)}% across`

/** "3 of 10 approved". */
export const tallyOf = (set: readonly Reference[]): string =>
  `${set.filter(({ approved }) => approved !== null).length} of ${set.length} approved`

// ## Reading the server's answer

/** A string, or null. */
const textOr = (raw: unknown): string | null => (typeof raw === 'string' ? raw : null)

/** A picture with a size to lay it out at, or null. */
function pictureFrom(raw: unknown): Reference['picture'] {
  if (!isObject(raw)) return null
  const { src, width, height } = raw
  return typeof src === 'string' && typeof width === 'number' && typeof height === 'number'
    ? { src, width, height }
    : null
}

/** One reference, or null for something else. */
function referenceFrom(raw: unknown): Reference | null {
  if (!isObject(raw) || typeof raw['n'] !== 'number') return null
  const { n, approved, notes, at } = raw
  return {
    n,
    name: textOr(raw['name']) ?? `Reference ${n}`,
    url: textOr(raw['url']),
    line: textOr(raw['line']),
    addedBy: raw['addedBy'] === 'agent' ? 'agent' : 'you',
    at: typeof at === 'number' ? at : null,
    picture: pictureFrom(raw['picture']),
    problem: textOr(raw['problem']),
    approved: isObject(approved) ? { by: approved['by'] === 'agent' ? 'agent' : 'you' } : null,
    notes: Array.isArray(notes)
      ? notes.map(parseNote).filter((note): note is Note => note !== null)
      : [],
  }
}

/** The set in an answer, throwing the server's reason when it refused. */
async function setFrom(res: Response): Promise<Reference[]> {
  const body: unknown = await res.json()
  if (!isObject(body) || body['ok'] !== true || !Array.isArray(body['references'])) {
    const reason = isObject(body) ? textOr(body['error']) : null
    throw new Error(reason ?? 'the gallery gave no reason')
  }
  return body['references'].map(referenceFrom).filter((one): one is Reference => one !== null)
}

const ROUTE = '/__atelier/inspiration'

/** A study's set as it stands on disk. */
const fetchSet = (study: string): Promise<Reference[]> =>
  fetch(`${ROUTE}?study=${encodeURIComponent(study)}`).then(setFrom)

/** Approves one or takes it back, and answers with the set that leaves. */
const sendApproval = (study: string, n: number, approved: boolean): Promise<Reference[]> =>
  fetch(`${ROUTE}/approve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ study, n, approved }),
  }).then(setFrom)

/** Sent as it is, with its name in the address, so a large picture is never held twice. */
function sendPicture(study: string, file: File): Promise<Reference[]> {
  const query = new URLSearchParams({ study, name: nameOf(file) })
  return fetch(`${ROUTE}/add?${query.toString()}`, { method: 'POST', body: file }).then(setFrom)
}

/** A file's own name, unless it is the one a browser makes up for anything pasted. */
const nameOf = ({ name }: File): string => {
  const stem = name.replace(/\.\w+$/, '').trim()
  return stem === '' || stem === 'image' ? 'Pasted picture' : stem
}

// ## Hearing of changes

/** What each open set on this page does when its study changes. */
const listening = new Set<(versions: Record<string, unknown>) => void>()
let stream: EventSource | null = null

/**
 * Opens the page's one stream while something listens and the page can be seen, and closes it
 * otherwise. A browser allows six connections to one server across every tab, so a tab nobody
 * is looking at holds none; coming back to it asks again instead.
 */
function tune(): void {
  const wanted = listening.size > 0 && !document.hidden
  if (wanted && stream === null) {
    stream = new EventSource(`${ROUTE}/events`)
    stream.addEventListener('message', (event: MessageEvent<string>) => {
      const versions: unknown = JSON.parse(event.data)
      if (isObject(versions)) for (const hear of listening) hear(versions)
    })
  } else if (!wanted && stream !== null) {
    stream.close()
    stream = null
  }
}

/** Calls back when a study's set changes on disk, or may have while the page was hidden. */
function onChange(study: string, changed: () => void): () => void {
  let known: unknown
  const hear = (versions: Record<string, unknown>): void => {
    if (versions[study] === known) return
    known = versions[study]
    changed()
  }
  const seen = (): void => {
    tune()
    if (!document.hidden) changed()
  }
  listening.add(hear)
  document.addEventListener('visibilitychange', seen)
  tune()
  return () => {
    listening.delete(hear)
    document.removeEventListener('visibilitychange', seen)
    tune()
  }
}

// ## A study's set

/** A study's references on screen, and what can be done to them. */
export type InspirationSet = {
  /** Null until the first answer. */
  references: Reference[] | null
  /** Why the set could not be read, while it could not. */
  failure: string | null
  reload: () => void
  approve: (n: number, approved: boolean) => void
  /** Adds pictures in turn, answering with how many went in. */
  add: (files: readonly File[]) => Promise<number>
}

/** What went wrong, in words. */
const reasonOf = (err: unknown): string =>
  err instanceof Error ? err.message : 'the gallery gave no reason'

/**
 * A study's set, or an empty one for null, kept current while it is on screen.
 *
 * An approval shows at once and is then replaced by the server's answer. Answers can arrive out
 * of order, so one asked for before the last change is dropped.
 */
export function useInspiration(
  study: string | null,
  say: (words: string, tone?: 'done' | 'error') => void,
): InspirationSet {
  const [held, setHeld] = useState<{ study: string; references: Reference[] } | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const asked = useRef(0)

  const settle = useCallback(
    async (id: string, asking: Promise<Reference[]>): Promise<string | null> => {
      asked.current += 1
      const mine = asked.current
      try {
        const references = await asking
        if (asked.current === mine) {
          setHeld({ study: id, references })
          setFailure(null)
        }
        return null
      } catch (err) {
        return reasonOf(err)
      }
    },
    [],
  )

  const reload = useCallback(() => {
    if (study === null || exported !== null) return
    void settle(study, fetchSet(study)).then((reason) => {
      if (reason !== null) setFailure(reason)
    })
  }, [study, settle])

  useEffect(() => {
    if (study === null || exported !== null) return undefined
    setFailure(null)
    reload()
    return onChange(study, reload)
  }, [study, reload])

  const approve = useCallback(
    (n: number, approved: boolean) => {
      if (study === null) return
      setHeld(
        (now) =>
          now && {
            ...now,
            references: now.references.map((one) =>
              one.n === n ? { ...one, approved: approved ? { by: 'you' as const } : null } : one,
            ),
          },
      )
      void settle(study, sendApproval(study, n, approved)).then((reason) => {
        if (reason === null) return
        say(`Not saved: ${reason}`, 'error')
        reload()
      })
    },
    [study, settle, reload, say],
  )

  const add = useCallback(
    async (files: readonly File[]) => {
      if (study === null) return 0
      let went = 0
      let refused: string | null = null
      for (const file of files) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- in turn, so they are numbered in the order they were given
        const reason = await settle(study, sendPicture(study, file))
        if (reason === null) went += 1
        else refused ??= `${file.name || 'A picture'} was not added: ${reason}`
      }
      // One toast is shown at a time, and what went wrong is the one to read.
      if (refused !== null) say(refused, 'error')
      else if (went > 0)
        say(went === 1 ? 'Added, already approved' : `Added ${went}, already approved`)
      return went
    },
    [study, settle, say],
  )

  const references = held !== null && held.study === study ? held.references : null
  return { references, failure: references === null ? failure : null, reload, approve, add }
}

// ## Its address

/** Where in a study's set the gallery is: the whole of it, or one reference opened. */
export type Place = { study: string; n: number | null }

/** `2026-12/checkout/inspiration/3`, as `?p=` carries it. */
export const placeRef = ({ study, n }: Place): string =>
  n === null ? `${study}/inspiration` : referenceId(study, n)

/**
 * The place a `?p=` names, as loosely as a round's is read, or null when it names a round.
 *
 * A study with references and no round yet is its set, however it is named.
 */
export function resolvePlace(ref: string | null, studies: readonly ManifestStudy[]): Place | null {
  const parsed = /^(?:(\d{4}-\d{2})\/)?([^/]+)(?:\/(inspiration)(?:\/(\d+))?)?\/?$/.exec(ref ?? '')
  if (parsed === null) return null
  const [, month, slug, named, n] = parsed
  const study = studies.find(
    (one) => one.inspiration && one.slug === slug && (month === undefined || one.month === month),
  )
  if (study === undefined) return null
  if (named === undefined && study.rounds.length > 0) return null
  return { study: study.id, n: n === undefined ? null : Number(n) }
}
