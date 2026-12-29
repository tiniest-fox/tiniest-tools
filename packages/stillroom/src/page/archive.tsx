// # Archived experiments, on the index
//
// One line about the archive over the list, and what a row says about its records. An
// experiment kept only there is a row on a grey ground, opening its newest record; one that is
// also here is its own row with a word on it. The list never waits for any of this.

import { messageOf } from '@tiniestfox/kit/errors'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { ArchiveView, StoredRecord } from '../experiment/model.ts'
import { getArchive } from './api.ts'
import { dayAndTime, type Shown } from './lookups.ts'
import { Command } from './past.tsx'

// ## Asking

/** The archive as the index holds it: `null` until asking has taken long enough to say so. */
export type Asked = ArchiveView | 'fetching' | null

/** How long the answer may take before the line says it is being fetched. */
const SAY_AFTER = 250

/** The archive, asked once when the index loads, and again by `retry`. */
export function useArchive(): { archive: Asked; retry: () => void } {
  const [archive, setArchive] = useState<Asked>(null)
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    let live = true
    const slow = setTimeout(() => live && setArchive('fetching'), SAY_AFTER)
    const settle = (now: ArchiveView): void => {
      clearTimeout(slow)
      if (live) setArchive(now)
    }
    getArchive().then(settle, (e: unknown) =>
      settle({
        state: 'refused',
        onGit: false,
        why: messageOf(e),
        records: [],
        unreadable: 0,
        kept: {},
      }),
    )
    return () => {
      live = false
      clearTimeout(slow)
    }
  }, [asked])
  return { archive, retry: useCallback(() => setAsked((n) => n + 1), []) }
}

// ## The line over the list

/** What the line says, and the command that would settle it. */
interface Words {
  readonly title: string
  readonly body: string
  readonly command?: string
}

const MISSING = 'Experiments kept only there are missing from this list.'

/** The words for an archive with nothing to show. */
function wordsFor(archive: ArchiveView | 'fetching'): Words {
  if (archive === 'fetching')
    return { title: 'Fetching the archive', body: 'Asking which experiments are stored.' }
  switch (archive.state) {
    case 'ready':
      return {
        title: 'Nothing archived yet',
        body: 'The agent archives an experiment once its results are written. To store one now, run:',
        command: 'stillroom archive <experiment>',
      }
    case 'offline':
      return { title: 'Can’t reach the archive', body: `${MISSING} Everything here is listed.` }
    case 'logged-out':
      return archive.onGit
        ? {
            title: 'Git couldn’t log in to the archive',
            body: `${MISSING} Log in to that repository with git, then try again.`,
          }
        : {
            title: 'You’re logged out of Cloudflare',
            body: `${MISSING} Log in, then try again.`,
            command: 'npx wrangler login',
          }
    case 'refused':
      return { title: 'Can’t read the archive', body: MISSING }
    case 'not-set-up':
      return {
        title: 'This repository has no archive',
        body: 'Experiments here exist only on this machine. To keep them, name an archive in .experiments/stillroom.config.json.',
      }
    default:
      return archive.state satisfies never
  }
}

const SHOWS: readonly (readonly [Shown, string])[] = [
  ['all', 'All'],
  ['here', 'On this machine'],
  ['archived', 'Archived'],
]

/** A count with its noun. */
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** The archive when it holds something to list, or `null`. */
const holding = (archive: ArchiveView | 'fetching'): ArchiveView | null =>
  archive !== 'fetching' &&
  archive.state === 'ready' &&
  archive.records.length + archive.unreadable > 0
    ? archive
    : null

/**
 * The list with its one line about the archive: over it, since what it says changes how the
 * list reads, but under it where there is no archive, which is an offer and hides nothing.
 */
export function WithArchive({
  archive,
  here,
  away,
  shown,
  onShow,
  onRetry,
  children,
}: {
  archive: Asked
  /** How many experiments are on this machine, and how many only in the archive. */
  here: number
  away: number
  shown: Shown
  onShow: (shown: Shown) => void
  onRetry: () => void
  children: ReactNode
}) {
  if (archive === null) return children
  const held = holding(archive)
  if (held !== null) {
    const { unreadable } = held
    return (
      <>
        <div className="sr-archiveline" role="status">
          <span className="sr-archivesay">
            {counted(here, 'experiment', 'experiments')} on this machine, {away} only in the archive
            {unreadable === 0
              ? null
              : `. ${counted(unreadable, 'record', 'records')} there can’t be read; stillroom history says why`}
          </span>
          <span className="sr-switch" role="group" aria-label="Show">
            {SHOWS.map(([one, label]) => (
              <button
                key={one}
                type="button"
                aria-pressed={shown === one}
                onClick={() => onShow(one)}
              >
                {label}
              </button>
            ))}
          </span>
        </div>
        {children}
      </>
    )
  }
  const { title, body, command } = wordsFor(archive)
  const why = archive === 'fetching' || archive.state === 'ready' ? null : archive.why
  const line = (
    <div className="sr-archiveline" role="status">
      <span className="sr-archivesay">
        <b>{title}.</b> {body}
        {why === null ? null : <span className="sr-archivewhy">{why}</span>}
      </span>
      {command === undefined ? null : <Command text={command} />}
      {why === null ? null : (
        <button type="button" className="sr-btn sr-retry" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
  return archive !== 'fetching' && archive.state === 'not-set-up' ? (
    <>
      {children}
      {line}
    </>
  ) : (
    <>
      {line}
      {children}
    </>
  )
}

// ## On a row

/** What a row says of its records, and each one as a link, folded away. */
export function Records({
  records,
  kept,
}: {
  records: readonly StoredRecord[]
  /** Whether a record holds the experiment here as it is now; `null` when it is not here. */
  kept: boolean | null
}) {
  if (records.length === 0) return null
  const words =
    kept === null ? 'only in the archive' : kept ? 'archived' : 'archived, changed since'
  return (
    <details className="sr-records">
      <summary>
        <Icon name="archive" size={11} /> {words} · {counted(records.length, 'record', 'records')}
      </summary>
      <ol>
        {records.map((r) => (
          <li key={r.ref}>
            <a className="sr-link" href={r.href}>
              {dayAndTime(r.archived)}
            </a>
            <span className="sr-muted">{r.by}</span>
          </li>
        ))}
      </ol>
    </details>
  )
}
