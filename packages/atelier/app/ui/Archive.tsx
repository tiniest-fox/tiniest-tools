// # Archived studies, on screen
//
// There is no archive screen: a study kept only in the archive is a card in the library,
// filed by the day it was made, on a grey ground. One that is also here is its local card
// with a word on it. Opening an archived one shows a record of it, with the way back to disk.

import { useState, type ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import {
  dayOf,
  draws,
  faces,
  isChosen,
  outcome,
  pictureUrl,
  REFERENCES,
  restore,
  unread,
  wasRestored,
  type Archive,
  type ArchiveState,
  type Entry,
  type Show,
  type StoredDesign,
  type StoredRecord,
  type StoredRound,
} from '../lib/archive'
import { hostOf } from '../lib/inspiration'
import { SETTLED } from '../lib/refs'
import { Chips } from './phone/Chips'
import { TabRail } from './header/TabRail'
import { useToast } from './Toast'
import './archive.css'

/** "1 study" or "3 studies". */
const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

// ## The line over the library

/** What the line says for each way the archive can have nothing to show. */
const SAYS: Record<Exclude<ArchiveState, 'ready'>, { title: string; body: string }> = {
  fetching: {
    title: 'Fetching the archive',
    body: 'Asking which studies are stored.',
  },
  empty: {
    title: 'Nothing archived yet',
    body: 'Picking a design archives its study. To store one without picking, run:',
  },
  offline: {
    title: 'Can’t reach the archive',
    body: 'Studies kept only there are missing from this list. Everything on this machine is here.',
  },
  'logged-out': {
    title: 'You’re logged out of Cloudflare',
    body: 'Studies kept only in the archive are missing from this list. Log in, then try again:',
  },
  refused: {
    title: 'Can’t read the archive',
    body: 'Studies kept only there are missing from this list.',
  },
  'not-set-up': {
    title: 'This repository has no archive',
    body: 'Studies here exist only on this machine unless git has them. To keep them, name an archive in .atelier/atelier.config.json.',
  },
}

/** The command that would settle a state, where one would. */
const COMMAND: Partial<Record<ArchiveState, string>> = {
  empty: 'atelier archive <study>',
  'logged-out': 'npx wrangler login',
}

/** The same for an archive on a git remote, whose login is git's own and has no one command. */
const NO_GIT_LOGIN = {
  title: 'Git couldn’t log in to the archive',
  body: 'Studies kept only there are missing from this list. Log in to that repository with git, then try again.',
}

/** What to say of the archive as it stands, and the command that would settle it. */
const wordsFor = (
  state: Exclude<ArchiveState, 'ready'>,
  onGit: boolean,
): { title: string; body: string; command: string | undefined; reasoned: boolean } =>
  state === 'logged-out' && onGit
    ? { ...NO_GIT_LOGIN, command: undefined, reasoned: true }
    : { ...SAYS[state], command: COMMAND[state], reasoned: state === 'refused' }

const SHOWS: Array<[Show, string]> = [
  ['all', 'All'],
  ['here', 'On this machine'],
  ['archived', 'Archived'],
]

/** A command to run in a terminal, copied by pressing it. */
function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const say = useToast()
  return (
    <button
      type="button"
      className="at-kept-command"
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => say('Clipboard blocked — nothing was copied', 'error'),
        )
      }}
    >
      <code>{text}</code>
      <Icon name={copied ? 'check' : 'copy'} size={12} />
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

/** Why the archive has nothing to show, and what would settle it. */
function Standing({
  state,
  onGit,
  why,
  onRetry,
}: {
  state: Exclude<ArchiveState, 'ready'>
  onGit: boolean
  why: string
  onRetry: () => void
}) {
  const { title, body, command, reasoned } = wordsFor(state, onGit)
  return (
    <>
      <span className="at-kept-line__say">
        <b>{title}.</b> {body}
        {reasoned && ` The reason: ${why}`}
      </span>
      {command !== undefined && <Command text={command} />}
      {(state === 'offline' || state === 'logged-out' || state === 'refused') && (
        <button type="button" className="at-btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </>
  )
}

/**
 * The library's list with its one line about the archive.
 *
 * Above the list, since what it says changes how the list reads. Without an archive it goes
 * below: that is an offer, and nothing is missing from the list.
 */
export function WithArchive({
  archive,
  entries,
  show,
  onShow,
  onRetry,
  children,
}: {
  archive: Archive
  /** Every entry, whatever the filter leaves. */
  entries: Entry[]
  show: Show
  onShow: (show: Show) => void
  onRetry: () => void
  children: ReactNode
}) {
  const { state, why, unreadable } = archive
  if (state === null) return children
  const here = entries.filter(({ local }) => local !== null).length
  const line = (
    <div className="at-kept-line" role="status">
      {state === 'ready' ? (
        <>
          <span className="at-kept-line__say">
            {count(here, 'study', 'studies')} on this machine, {entries.length - here} only in the
            archive{unreadable > 0 && `. ${unread(unreadable)}`}
          </span>
          <span className="at-kept-filter" role="group" aria-label="Show">
            {SHOWS.map(([one, label]) => (
              <button
                type="button"
                key={one}
                aria-pressed={show === one}
                onClick={() => onShow(one)}
              >
                {label}
              </button>
            ))}
          </span>
        </>
      ) : (
        <Standing state={state} onGit={archive.onGit} why={why} onRetry={onRetry} />
      )}
    </div>
  )
  return (
    <>
      {state !== 'not-set-up' && line}
      {children}
      {state === 'not-set-up' && line}
    </>
  )
}

// ## On a card

/**
 * What a card says about the archive: that the study is only there, or that one here is
 * stored too. Nothing for a study that was never archived, or while that cannot be checked.
 */
export function KeptMark({ entry, archive }: { entry: Entry; archive: Archive }) {
  if (entry.records.length === 0) return null
  const words =
    entry.local === null
      ? 'only in the archive'
      : archive.kept[entry.id] === true
        ? 'archived'
        : 'archived, changed since'
  return (
    <>
      <span className="at-kept">
        <Icon name="archive" size={11} /> {words}
      </span>
      {entry.local === null && entry.records.length > 1 && (
        <span>{count(entry.records.length, 'record')}</span>
      )}
    </>
  )
}

/** A stored picture, in the box a live thumbnail gets. */
function StoredThumb({
  record,
  round,
  design,
}: {
  record: StoredRecord
  round: string
  design: StoredDesign
}) {
  return (
    <div className="at-card__thumb">
      {design.drawn && (
        <img src={pictureUrl(record, round, design.name)} alt="" loading="lazy" decoding="async" />
      )}
    </div>
  )
}

/** The pictures on an archived study's card. */
export function StoredStrip({ record, most }: { record: StoredRecord; most: number }) {
  return faces(record)
    .slice(0, most)
    .map(({ round, design }) => (
      <StoredThumb key={design.name} record={record} round={round} design={design} />
    ))
}

/** What an archived study's card counts, in the words a local one uses. */
export function StoredCounts({ record }: { record: StoredRecord }) {
  const rounds = record.rounds.length
  if (rounds === 0) return <span>{count(record.references.length, 'reference')}</span>
  return (
    <>
      <span>{count(faces(record).length, 'design')}</span>
      {rounds > 1 && <span>{count(rounds, 'round')}</span>}
    </>
  )
}

// ## A study's records

/**
 * The row of a study's records, newest first, starting with the study here when there is one.
 *
 * A day that holds two records gives each its time, or the row would offer the same date twice.
 */
export function Records({
  records,
  on,
  here,
  phone,
  onHere,
  onOpen,
}: {
  records: StoredRecord[]
  /** The record on screen, or null for the study here. */
  on: string | null
  here: boolean
  phone: boolean
  onHere: () => void
  onOpen: (ref: string) => void
}) {
  if (records.length === 0) return null
  const days = records.map((record) => dayOf(record, false))
  const items = records.map((record, i) => ({
    id: record.ref,
    primary: dayOf(record, days.filter((day) => day === days[i]).length > 1),
    secondary: outcome(record),
  }))
  if (phone) {
    return (
      <nav className="at-phone__chips" aria-label="Records">
        {here && (
          <button type="button" aria-pressed={on === null} onClick={onHere}>
            Here now
          </button>
        )}
        {items.map(({ id, primary }) => (
          <button type="button" key={id} aria-pressed={on === id} onClick={() => onOpen(id)}>
            {primary}
          </button>
        ))}
      </nav>
    )
  }
  return (
    <TabRail
      label="Records"
      activeId={on ?? HERE}
      onSelect={(id) => (id === HERE ? onHere() : onOpen(id))}
      items={here ? [{ id: HERE, primary: 'Here now' }, ...items] : items}
    />
  )
}

/** The tab for the study on this machine, which no record's ref can spell. */
const HERE = 'here'

/** The rounds of an opened record, its references ahead of them as in a local study. */
export function RecordRounds({
  record,
  on,
  phone,
  onOpen,
}: {
  record: StoredRecord
  on: string
  phone: boolean
  onOpen: (round: string) => void
}) {
  const { rounds, references } = record
  const tabs = [
    ...(references.length > 0
      ? [{ id: REFERENCES, primary: 'Inspiration', trailing: String(references.length) }]
      : []),
    ...rounds.map(({ name, designs }) => ({
      id: name,
      primary: name,
      keyword: name === SETTLED,
      trailing: String(designs.length),
    })),
  ]
  if (tabs.length < 2) return null
  // Newest first and the references last, as a study's own rounds are at that width.
  if (phone) {
    return (
      <Chips
        label="Rounds"
        tall
        chips={tabs
          .toReversed()
          .map(({ id, primary, trailing }) => ({ id, name: primary, count: trailing }))}
        on={on}
        onPick={onOpen}
      />
    )
  }
  return <TabRail label="Rounds" activeId={on} onSelect={onOpen} items={tabs} />
}

// ## An opened record

/**
 * The thin bar over an opened record: when it was archived, by whom, what it settled, and
 * Restore. Keyed by the record, so one record's refusal is never shown over another.
 */
export function RecordBar({
  record,
  newer,
  here,
  onOpenLocal,
}: {
  record: StoredRecord
  /** How many records of this study are newer. */
  newer: number
  /** Whether the study is on this machine, so there is something for "Open it" to open. */
  here: boolean
  onOpenLocal: () => void
}) {
  const [step, setStep] = useState<'rest' | 'busy' | 'done'>(() =>
    here && wasRestored(record.ref) ? 'done' : 'rest',
  )
  const [refused, setRefused] = useState<string | null>(null)
  const start = (): void => {
    setStep('busy')
    setRefused(null)
    restore(record.ref).then(
      () => setStep('done'),
      (err: unknown) => {
        setStep('rest')
        setRefused(err instanceof Error ? err.message : 'the gallery gave no reason')
      },
    )
  }
  const settled = record.settled
    ? record.chosen.length === 0
      ? 'Settled'
      : `Settled on ${outcome(record)}`
    : 'Not settled'
  return (
    <>
      <div className="at-record">
        <Icon name="archive" size={14} />
        <span className="at-record__when">
          <b>{dayOf(record, true)}</b>
          <span>
            Archived by {record.by ?? 'you'} · {settled}
            {newer > 0 && ` · ${count(newer, 'newer record')}`}
          </span>
        </span>
        {step === 'done' ? (
          <span className="at-record__done" role="status">
            <Icon name="check" size={13} /> Restored to your studies
            {here && (
              <button type="button" onClick={onOpenLocal}>
                Open it
              </button>
            )}
          </span>
        ) : (
          <button
            type="button"
            className="at-btn at-btn--go"
            disabled={step === 'busy'}
            onClick={start}
          >
            {step === 'busy' ? 'Restoring…' : 'Restore'}
          </button>
        )}
      </div>
      {refused !== null && (
        <div className="at-record__refused" role="alert">
          <Icon name="warn" size={14} />
          <span>
            <b>Not restored.</b> {refused}
          </span>
        </div>
      )}
    </>
  )
}

/** A notice in place of what would be on the canvas. */
function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="at-kept-notice">
      <h2>{title}</h2>
      {children}
    </div>
  )
}

/** What a design with no picture says, wherever its picture would be. */
const UNDRAWN = 'It did not draw when it was archived. Its source is kept.'

/** One round of a record: its designs as they were drawn, or that none of them was. */
export function RecordRound({
  record,
  round,
  phone,
}: {
  record: StoredRecord
  round: StoredRound
  phone: boolean
}) {
  const { designs } = round
  if (!draws(round)) {
    return (
      <Notice title={`${round.name} no longer draws`}>
        <p>
          It was already broken when it was archived. Its source and notes are kept, and restoring
          brings them back.
        </p>
      </Notice>
    )
  }
  if (phone) {
    return (
      <div className="at-phone__grid">
        {designs.map((design) => (
          <div className="at-phone__tile" key={design.name}>
            <StoredThumb record={record} round={round.name} design={design} />
            <b>{design.title}</b>
            {isChosen(record, round.name, design.name) && (
              <span className="at-kept-chosen">Chosen</span>
            )}
            <span className="at-phone__claim">{design.claim ?? 'No claim written'}</span>
            {!design.drawn && <span className="at-phone__claim">{UNDRAWN}</span>}
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="at-grid" style={{ ['--columns' as string]: designs.length === 1 ? 1 : 2 }}>
      {designs.map((design) => (
        <article className="at-design at-design--stored" key={design.name}>
          <div className="at-design__text">
            <div className="at-design__eyebrow">
              {round.name}
              {isChosen(record, round.name, design.name) && ' · chosen'}
            </div>
            <h2 className="at-design__name">{design.title}</h2>
            <p className="at-design__claim">{design.claim ?? 'No claim written'}</p>
            {design.why !== null && <p className="at-design__why">{design.why}</p>}
          </div>
          <div className="at-design__preview">
            {design.drawn ? (
              <img
                src={pictureUrl(record, round.name, design.name)}
                alt={`${design.title}, as it was archived`}
              />
            ) : (
              <p>{UNDRAWN}</p>
            )}
          </div>
        </article>
      ))}
      {designs.length > 1 && designs.length % 2 === 1 && (
        <div className="at-design at-design--ghost" />
      )}
    </div>
  )
}

/** A record's references in words, which is all of them a record holds outside its source. */
export function RecordReferences({ record }: { record: StoredRecord }) {
  if (record.references.length === 0) {
    return (
      <Notice title="No references left">
        <p>
          They had all been removed when it was archived. Notes about the set are kept, and
          restoring brings them back.
        </p>
      </Notice>
    )
  }
  return (
    <div className="at-kept-refs">
      <p>The pictures are kept with the source. Restoring the study brings them back.</p>
      <ol>
        {record.references.map(({ n, name, url, line, addedBy, approved, notes }) => {
          const host = hostOf(url)
          return (
            <li key={n} data-on={approved !== null || undefined}>
              <span className="at-design__eyebrow">
                {String(n).padStart(2, '0')}
                {addedBy === 'you' && ' · yours'}
                {approved !== null &&
                  (approved.by === 'agent' ? ' · approved via the agent' : ' · approved')}
              </span>
              <h2 className="at-design__name">{name}</h2>
              {line !== null && <p>{line}</p>}
              {url !== null && host !== null && (
                <a className="at-source" href={url} target="_blank" rel="noreferrer">
                  {host}
                </a>
              )}
              {notes.length > 0 && (
                <ul>
                  {notes.map((note) => (
                    <li key={note}>{note.replace(/^-\s+/, '')}</li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** An address naming a record that is not on screen: not fetched yet, out of reach, or not there. */
export function NoRecord({
  archive,
  name,
  onRetry,
}: {
  archive: Archive
  name: string
  onRetry: () => void
}) {
  const { state, why } = archive
  if (state === null) return null
  const waiting = state === 'fetching'
  if (state === 'ready' || state === 'empty') {
    return (
      <Notice title="No such record">
        <p>{name} is not in this repository’s archive.</p>
      </Notice>
    )
  }
  const { title, body, command } = wordsFor(state, archive.onGit)
  return (
    <Notice title={title}>
      <p>{waiting || state === 'not-set-up' ? body : why || `${name} can’t be shown.`}</p>
      {command !== undefined && <Command text={command} />}
      {!waiting && state !== 'not-set-up' && (
        <button type="button" className="at-btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </Notice>
  )
}
