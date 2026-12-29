// # The archive, in the chrome
//
// This repository's archived studies as the dev server lists them, and how they join the
// ones on this machine in one library. `src/vite/archiveRoutes.ts` is the half that answers.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ManifestStudy } from 'virtual:atelier-manifest'
import { isObject } from '@tiniestfox/kit/json'
import { exported } from './exported'
import { SETTLED } from './refs'

// ## What is stored

/** One design of a record. */
export type StoredDesign = {
  name: string
  title: string
  claim: string | null
  why: string | null
  /** Whether a picture of it was stored. One without did not draw when it was archived. */
  drawn: boolean
}

/** One round of a record. */
export type StoredRound = {
  name: string
  /** The day it was made, `YYYY-MM-DD`, or null when nothing recorded one. */
  day: string | null
  designs: StoredDesign[]
}

/** One reference of a record, in words: its picture is in the source, which restoring opens. */
export type StoredReference = {
  n: number
  name: string
  url: string | null
  line: string | null
  addedBy: 'you' | 'agent'
  day: string | null
  /** Who recorded its approval, or null for one that was not approved. */
  approved: { by: 'you' | 'agent' } | null
  notes: string[]
}

/** One dated record of a study. */
export type StoredRecord = {
  /** `2026-12/checkout@2026-12-27T101500000Z`, which names exactly this one. */
  ref: string
  /** The study's id, the same one it has when it is on this machine. */
  study: string
  title: string
  /** When it was archived, as an ISO time. */
  archived: string
  /** Who archived it, or null for whoever is running this gallery. */
  by: string | null
  settled: boolean
  /** The designs it settled on, as `v2/ledger`. */
  chosen: string[]
  /** Empty for a study archived before it had a design. */
  rounds: StoredRound[]
  /** Empty for a study with none, and for a record from before there were any. */
  references: StoredReference[]
}

/** How the archive stands. `null` is not known yet, for the moment before that is worth saying. */
export type ArchiveState =
  | 'fetching'
  | 'ready'
  | 'empty'
  | 'offline'
  | 'logged-out'
  | 'refused'
  | 'not-set-up'

/** The archive as the chrome holds it. */
export type Archive = {
  state: ArchiveState | null
  /** Whether it is reached through git rather than Cloudflare, which logs in another way. */
  onGit: boolean
  /** What went wrong, in the server's words. */
  why: string
  /** Newest first. Kept through a failure, so a record being read stays on screen. */
  records: StoredRecord[]
  /** How many more there are that could not be read. */
  unreadable: number
  /** The studies here that have records: whether one holds the study as it is now. */
  kept: Record<string, boolean>
}

const UNKNOWN: Archive = {
  state: null,
  onGit: false,
  why: '',
  records: [],
  unreadable: 0,
  kept: {},
}

// ## Reading the server's answer

/** A string, or null. */
const textOr = (raw: unknown): string | null => (typeof raw === 'string' ? raw : null)

/** The objects in a list, each read by `read`, without the ones it could not. */
const each = <T>(raw: unknown, read: (one: Record<string, unknown>) => T | null): T[] =>
  Array.isArray(raw)
    ? raw.flatMap((one: unknown) => {
        const found = isObject(one) ? read(one) : null
        return found === null ? [] : [found]
      })
    : []

/** One round, or null for something else. */
function roundFrom(raw: Record<string, unknown>): StoredRound | null {
  const name = textOr(raw['name'])
  if (name === null) return null
  return {
    name,
    day: textOr(raw['day']),
    designs: each(raw['designs'], (one) => {
      const design = textOr(one['name'])
      return design === null
        ? null
        : {
            name: design,
            title: textOr(one['title']) ?? design,
            claim: textOr(one['claim']),
            why: textOr(one['why']),
            drawn: one['drawn'] === true,
          }
    }),
  }
}

/** The strings in a list. */
const texts = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((one): one is string => typeof one === 'string') : []

/** One reference, or null for something else. */
function referenceFrom(raw: Record<string, unknown>): StoredReference | null {
  const { n, approved } = raw
  if (typeof n !== 'number') return null
  return {
    n,
    name: textOr(raw['name']) ?? `Reference ${n}`,
    url: textOr(raw['url']),
    line: textOr(raw['line']),
    addedBy: raw['addedBy'] === 'agent' ? 'agent' : 'you',
    day: textOr(raw['day']),
    approved: isObject(approved) ? { by: approved['by'] === 'agent' ? 'agent' : 'you' } : null,
    notes: texts(raw['notes']),
  }
}

/** One record, or null for something else. */
function recordFrom(raw: Record<string, unknown>): StoredRecord | null {
  const ref = textOr(raw['ref'])
  const study = textOr(raw['study'])
  const archived = textOr(raw['archived'])
  if (ref === null || study === null || archived === null) return null
  return {
    ref,
    study,
    archived,
    title: textOr(raw['title']) ?? study,
    by: textOr(raw['by']),
    settled: raw['settled'] === true,
    chosen: texts(raw['chosen']),
    rounds: each(raw['rounds'], roundFrom),
    references: each(raw['references'], referenceFrom),
  }
}

/** The server's answer. `before` is what was known, whose records outlive a failure. */
export function archiveFrom(raw: unknown, before: Archive = UNKNOWN): Archive {
  const held = isObject(raw) ? raw : {}
  const state = held['state']
  const why = textOr(held['why']) ?? ''
  if (state === 'not-set-up') return { ...UNKNOWN, state }
  const onGit = held['place'] === 'refs' || held['place'] === 'local'
  if (state !== 'ready') {
    const known = state === 'offline' || state === 'logged-out' ? state : 'refused'
    return { ...before, state: known, onGit, why: why || 'The gallery gave no reason.' }
  }
  const records = each(held['records'], recordFrom)
  const unreadable = typeof held['unreadable'] === 'number' ? held['unreadable'] : 0
  const kept = Object.entries(isObject(held['kept']) ? held['kept'] : {})
  return {
    state: records.length > 0 ? 'ready' : unreadable > 0 ? 'refused' : 'empty',
    onGit,
    why: records.length > 0 ? '' : unread(unreadable),
    records,
    unreadable,
    kept: Object.fromEntries(kept.map(([id, same]) => [id, same === true])),
  }
}

/** What to say of records whose manifest could not be read. */
export const unread = (count: number): string =>
  `${count} ${count === 1 ? 'record' : 'records'} can’t be read; atelier history says why.`

// ## Asking

/** Long enough for the answer that no archive is named, which never leaves this machine. */
const BRIEF = 200
/** How long an answer is trusted when the window is only clicked back into. */
const RECENT = 10_000

/**
 * The archive, asked for as the gallery opens and again on coming back to the window, since a
 * study is archived from a terminal. `retry` asks at once and says that it is.
 */
export function useArchive(): { archive: Archive; retry: () => void } {
  const [archive, setArchive] = useState(UNKNOWN)
  const asked = useRef(0)

  const ask = useCallback(() => {
    asked.current = Date.now()
    const mine = asked.current
    // Only the newest question's answer counts, or a slow failure lands on a later success.
    const settle = (raw: unknown): void => {
      if (asked.current === mine) setArchive((before) => archiveFrom(raw, before))
    }
    void fetch('/__atelier/archive')
      .then((res) => res.json() as Promise<unknown>)
      .then(settle)
      .catch(() => settle({ why: 'This gallery’s server did not answer. Is it still running?' }))
  }, [])

  useEffect(() => {
    // An export has no server to ask.
    if (exported !== null) return undefined
    ask()
    const slow = setTimeout(() => {
      setArchive((now) => (now.state === null ? { ...now, state: 'fetching' } : now))
    }, BRIEF)
    const back = (): void => {
      if (Date.now() - asked.current > RECENT) ask()
    }
    window.addEventListener('focus', back)
    return () => {
      clearTimeout(slow)
      window.removeEventListener('focus', back)
    }
  }, [ask])

  const retry = useCallback(() => {
    setArchive((now) => ({ ...now, state: 'fetching' }))
    ask()
  }, [ask])
  return { archive, retry }
}

// ## One library

/** A study as the library lists it: on this machine, in the archive, or both. */
export type Entry = {
  id: string
  title: string
  /** Local midnight of the day its newest round was made, or 0 when none was recorded. */
  created: number
  local: ManifestStudy | null
  /** Newest first. Empty while the archive cannot be read. */
  records: StoredRecord[]
}

/** Which studies the library is narrowed to. */
export type Show = 'all' | 'here' | 'archived'

/** Every study once, newest first: the local ones, and the ones only the archive has. */
export function entriesOf(studies: ManifestStudy[], archive: Archive): Entry[] {
  const records = new Map<string, StoredRecord[]>()
  // Out of reach, a study kept only there could be listed but not opened.
  for (const record of archive.state === 'ready' ? archive.records : []) {
    records.set(record.study, [...(records.get(record.study) ?? []), record])
  }
  const here = studies.map((study): Entry => {
    const { id, title, created } = study
    return { id, title, created, local: study, records: records.get(id) ?? [] }
  })
  for (const { id } of studies) records.delete(id)
  const away = [...records].flatMap(([id, held]): Entry[] => {
    const [newest] = held
    return newest === undefined
      ? []
      : [{ id, title: newest.title, created: madeOn(newest), local: null, records: held }]
  })
  return [...here, ...away].toSorted(
    (a, b) => b.created - a.created || slug(a.id).localeCompare(slug(b.id)),
  )
}

/** A study's name in its id, past the month. */
const slug = (id: string): string => id.slice(id.indexOf('/') + 1)

/** The entries a filter leaves. */
export const shown = (entries: Entry[], show: Show): Entry[] =>
  entries.filter(
    ({ local, records }) =>
      show === 'all' || (show === 'here' ? local !== null : records.length > 0),
  )

/**
 * The day a record's study was made, as a local study is filed: its newest round's, or its
 * newest reference's where it had no round yet.
 */
function madeOn({ rounds, references }: StoredRecord): number {
  const days = (rounds.length > 0 ? rounds : references).map(({ day }) => {
    const [year, month, date] = (day ?? '').split('-').map(Number)
    if (year === undefined || month === undefined || date === undefined) return 0
    const at = new Date(year, month - 1, date).getTime()
    return Number.isFinite(at) ? at : 0
  })
  return Math.max(0, ...days)
}

// ## Reading one record

/** Whether any of a round's designs has a picture to show. */
export const draws = ({ designs }: StoredRound): boolean => designs.some(({ drawn }) => drawn)

/**
 * The round an opened record starts on: the last one worked in, as for a local study, passing
 * over any that has nothing to show.
 */
export const openingRound = ({ rounds }: StoredRecord): StoredRound | null =>
  rounds.findLast((round) => round.name !== SETTLED && draws(round)) ?? rounds.at(-1) ?? null

/** Whether a design is one the record settled on. */
export const isChosen = (record: StoredRecord, round: string, design: string): boolean =>
  record.chosen.includes(`${round}/${design}`) || (record.settled && round === SETTLED)

/** What a record settled on, by the names the designs give themselves. */
export function outcome(record: StoredRecord): string {
  if (!record.settled) return 'Not settled'
  const names = record.chosen.map((ref) => {
    const [round, name] = ref.split('/')
    const design = record.rounds
      .find((one) => one.name === round)
      ?.designs.find((one) => one.name === name)
    return design?.title ?? ref
  })
  return names.length === 0 ? 'Settled' : names.join(', ')
}

/**
 * The designs that stand for a record on its card: the chosen one, then what it was up
 * against, those with no picture last.
 */
export function faces(record: StoredRecord): Array<{ round: string; design: StoredDesign }> {
  const from = record.chosen[0]?.split('/')[0]
  const round = record.rounds.find(({ name }) => name === from) ?? openingRound(record)
  if (round === null) return []
  const place = ({ name, drawn }: StoredDesign): number =>
    record.chosen.includes(`${round.name}/${name}`) ? 0 : drawn ? 1 : 2
  return round.designs
    .toSorted((a, b) => place(a) - place(b))
    .map((design) => ({ round: round.name, design }))
}

/** A record's ref with a round in it, as `atelier history` takes one. */
export const roundRef = (record: StoredRecord, round: string): string =>
  record.ref.replace('@', `/${round}@`)

/** The name its references go by where a round's would be. No round is called this. */
export const REFERENCES = 'inspiration'

/** The record a `?r=` names, and its round or references, read as loosely as `atelier history` does. */
export function resolveRecord(
  ref: string,
  records: StoredRecord[],
): { record: StoredRecord; round: StoredRound | null; references: boolean } | null {
  const parsed = /^(?:(\d{4}-\d{2})\/)?([^/@]+)(?:\/(v\d+|final|inspiration))?(?:@(.+))?$/.exec(ref)
  if (parsed === null) return null
  const [, month, named, name, when = ''] = parsed
  const start = when.replace(/[:.]/g, '')
  const record = records.find(({ study, ref: full }) => {
    const [itsMonth, itsSlug] = study.split('/')
    return (
      itsSlug === named &&
      (month === undefined || itsMonth === month) &&
      full.slice(study.length + 1).startsWith(start)
    )
  })
  if (record === undefined) return null
  const round = record.rounds.find((one) => one.name === name) ?? null
  // Named, or all there is, even when every reference had been removed.
  const references =
    record.rounds.length === 0 || (name === REFERENCES && record.references.length > 0)
  return { record, round, references }
}

/** Where a stored picture is served. */
export const pictureUrl = (record: StoredRecord, round: string, design: string): string =>
  `/__atelier/archive/picture?r=${encodeURIComponent(record.ref)}&d=${encodeURIComponent(`${round}/${design}`)}`

/** The day a record was archived, and its time when that is asked for. */
export function dayOf({ archived }: StoredRecord, timed: boolean): string {
  const at = new Date(archived)
  const day = at.toLocaleDateString('en', {
    day: 'numeric',
    month: 'long',
    ...(at.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  })
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return timed ? `${day}, ${time}` : day
}

// ## Restoring

/** Where the record being restored is remembered, for this tab. */
const RESTORED = 'atelier:restored'

/**
 * Restores a record, rejecting with the server's reason when it refuses.
 *
 * Remembered before it is asked for, because the study arriving reloads this page, and the
 * reload can come before the answer does. Only a refusal forgets it: the reload also cuts the
 * request off, and that looks like a failure from here.
 */
export async function restore(ref: string): Promise<void> {
  sessionStorage.setItem(RESTORED, ref)
  const answer: unknown = await fetch('/__atelier/archive/restore', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ref }),
  }).then((res) => res.json())
  if (isObject(answer) && answer['ok'] === true) return
  sessionStorage.removeItem(RESTORED)
  throw new Error(
    (isObject(answer) ? textOr(answer['error']) : null) ?? 'the gallery gave no reason',
  )
}

/** Whether this tab restored that record. */
export const wasRestored = (ref: string): boolean => sessionStorage.getItem(RESTORED) === ref
