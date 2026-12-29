// # A study's inspiration, on screen
//
// The set as a grid of cells like a round's, and one reference opened the way a design is. A
// reference is approved or left alone; anything else to say about one is a pinned note.

import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { lineOf, type InspirationSet, type Reference } from '../../lib/inspiration'
import type { Counts, ReferenceNotes, Stranded } from '../../lib/referenceNotes'
import type { Card } from '../../lib/state'
import '../grid.css'
import { StepRail } from '../header/StepRail'
import { Notes } from '../Notes'
import { Panel, type Mode, type Side } from '../Panel'
import { PhoneDesign } from '../phone/PhoneDesign'
import { About, AddYourOwn, Approve, ByAgent, Preview, Source, Whole } from './parts'

/** A reference's number as every screen writes it, with whose it is. */
const eyebrow = ({ n, addedBy }: Reference): string =>
  `${String(n).padStart(2, '0')}${addedBy === 'you' ? ' · yours' : ''}`

/** "1 note" or "3 notes". */
const notesWord = (count: number): string => (count === 1 ? '1 note' : `${count} notes`)

/** How many notes one has, with those only this page knows of said apart. */
function NoteCounts({ written, unwritten }: Counts) {
  return (
    <>
      {written > 0 && <span>{notesWord(written)}</span>}
      {unwritten > 0 && (
        <span className="at-unwritten" title="The agent cannot see these until you write them">
          {written > 0 ? unwritten : notesWord(unwritten)} not written
        </span>
      )}
    </>
  )
}

// ## The set

/** What the two layouts of the set are handed. */
type GridProps = {
  references: Reference[]
  /** The one last opened, brought back into view on the way out of it. */
  last: number | null
  /** How many notes on one are still open, and how many the agent cannot see yet. */
  counts: (reference: Reference) => Counts
  onOpen: (n: number) => void
  onApprove: (n: number, approved: boolean) => void
  /** Adds pictures, answering with how many went in. */
  onAdd: (files: File[]) => void
}

/** Puts the reference last opened back in the middle of the screen, once, as the set draws. */
function useReturn(last: number | null) {
  const home = useRef<HTMLDivElement>(null)
  useEffect(() => {
    home.current?.querySelector(`[data-n="${last}"]`)?.scrollIntoView({ block: 'center' })
    // oxlint-disable-next-line react/exhaustive-deps -- on arriving, and never again
  }, [])
  return home
}

/** The set on a desk, two to a row, each with its words beside a tall look at the page. */
function DeskGrid({ references, last, counts, onOpen, onApprove, onAdd }: GridProps) {
  const home = useReturn(last)
  return (
    <div className="at-grid at-set" ref={home}>
      {references.map((reference) => {
        const { n, name } = reference
        const approved = reference.approved !== null
        return (
          <article
            key={n}
            data-n={n}
            className="at-design"
            data-on={approved || undefined}
            onClick={() => onOpen(n)}
          >
            <div className="at-design__text">
              <div className="at-design__eyebrow">{eyebrow(reference)}</div>
              <h2 className="at-design__name">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    onOpen(n)
                  }}
                >
                  {name}
                </button>
              </h2>
              <p className="at-design__why">{lineOf(reference)}</p>
              <div className="at-design__meta">
                <Source reference={reference} />
                <NoteCounts {...counts(reference)} />
                <ByAgent reference={reference} />
                <span className="at-spacer" />
                <Approve reference={reference} onApprove={onApprove} />
              </div>
            </div>
            <div className="at-design__preview">
              <Preview reference={reference} />
            </div>
          </article>
        )
      })}
      <AddYourOwn onAdd={onAdd} />
      {references.length % 2 === 0 && <div className="at-design at-design--ghost" />}
    </div>
  )
}

/** The set on a phone, one to a row and picture first. */
function PhoneGrid({ references, last, counts, onOpen, onApprove, onAdd }: GridProps) {
  const home = useReturn(last)
  return (
    <div className="at-phone__set" ref={home}>
      {references.map((reference) => {
        const { n, name } = reference
        return (
          <div
            key={n}
            data-n={n}
            className="at-reftile"
            data-on={reference.approved !== null || undefined}
          >
            {/* A picture that is not there has a link in its place, and a link cannot sit in a
                button. */}
            <div className="at-reftile__picture" onClick={() => onOpen(n)}>
              <Preview reference={reference} />
            </div>
            <span className="at-phone__eyebrow">
              {eyebrow(reference)} · <Source reference={reference} />
            </span>
            <button type="button" className="at-reftile__name" onClick={() => onOpen(n)}>
              {name}
            </button>
            <span className="at-phone__claim">{lineOf(reference)}</span>
            <div className="at-reftile__foot">
              <Approve reference={reference} onApprove={onApprove} />
              <span className="at-phone__tileMeta">
                <NoteCounts {...counts(reference)} /> <ByAgent reference={reference} />
              </span>
            </div>
          </div>
        )
      })}
      <AddYourOwn onAdd={onAdd} phone />
    </div>
  )
}

/** The whole set, or why there is nothing of it to show yet. */
export function InspirationGrid({
  set,
  phone,
  ...grid
}: { set: InspirationSet; phone: boolean } & Omit<
  GridProps,
  'references' | 'onApprove' | 'onAdd'
>) {
  const end = useRef<HTMLDivElement>(null)
  const { references, failure } = set
  if (references === null) return <Unread failure={failure} onRetry={set.reload} />
  // What was just added lands last, which may be a long way below.
  const add = (files: File[]): void => {
    void set.add(files).then((went) => {
      if (went > 0) requestAnimationFrame(() => end.current?.scrollIntoView({ block: 'end' }))
    })
  }
  const Grid = phone ? PhoneGrid : DeskGrid
  return (
    <>
      <Grid {...grid} references={references} onApprove={set.approve} onAdd={add} />
      <div ref={end} />
    </>
  )
}

/** The set not read yet, which takes a moment, or not readable. */
function Unread({ failure, onRetry }: { failure: string | null; onRetry: () => void }) {
  if (failure === null) return null
  return (
    <div className="at-empty" role="alert">
      <p>The references could not be read: {failure}</p>
      <button type="button" className="at-btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

/** An address naming a reference the set does not have, since the agent may remove one. */
export function NoReference({
  set,
  n,
  onSet,
}: {
  set: InspirationSet
  n: number
  onSet: () => void
}) {
  if (set.references === null) return <Unread failure={set.failure} onRetry={set.reload} />
  return (
    <div className="at-empty">
      <p>Reference {n} is no longer in the set.</p>
      <button type="button" className="at-btn" onClick={onSet}>
        See the rest
      </button>
    </div>
  )
}

// ## One reference, opened

/** The rail over an opened reference. Approved ones carry a tick. */
export function ReferenceRail({
  references,
  on,
  onOpen,
}: {
  references: Reference[]
  on: number
  onOpen: (n: number) => void
}) {
  return (
    <StepRail
      label="Inspiration"
      noun="reference"
      activeId={String(on)}
      onSelect={(id) => onOpen(Number(id))}
      items={references.map(({ n, name, approved }) => ({
        id: String(n),
        primary: name,
        title: '← / → to step',
        mark: approved === null ? undefined : <Icon name="check" size={11} />,
      }))}
    />
  )
}

/** The Notes panel's contents, for a reference. */
const notesOn = (reference: Reference, notes: ReferenceNotes, home: string, draft: boolean) => (
  <Notes
    // Its own on each reference, so a draft left here does not take the keyboard from the next.
    key={home}
    notes={reference.notes}
    pending={notes.pending}
    draft={draft ? notes.draft : null}
    // A picture with a written note is never replaced, so its pins point at what they did.
    orphans={[]}
    busy={notes.busy}
    round={home}
    onType={notes.type}
    onCommit={notes.commit}
    onDiscard={notes.discard}
    onDrop={notes.drop}
    onToggle={notes.toggle}
    onCopy={notes.copy}
    onWrite={notes.write}
  />
)

/** The picture on a desk, taking a click as a pin while the notes are open beside it. */
export function ReferenceStage({
  reference,
  notes,
  pinning,
}: {
  reference: Reference
  notes: ReferenceNotes
  pinning: boolean
}) {
  return (
    <div className="at-refstage">
      <div className="at-refstage__paper">
        <Whole
          key={reference.n}
          reference={reference}
          marks={notes.marks}
          onPin={pinning ? notes.pin : null}
        />
      </div>
    </div>
  )
}

/** The panel beside it: what the reference is, over its notes. */
export function ReferencePanel({
  reference,
  notes,
  home,
  card,
  onCard,
}: {
  reference: Reference
  notes: ReferenceNotes
  /** Where the notes are kept, as the commands name it. */
  home: string
  card: Card
  onCard: (card: Partial<Card>) => void
}) {
  return (
    <Panel
      side={card.side}
      mode={card.mode}
      tabs={[{ id: 'notes', label: 'Notes', count: notes.outstanding }]}
      active="notes"
      onTab={() => undefined}
      onDock={(dock: { side: Side; mode: Mode }) => onCard(dock)}
      onClose={() => onCard({ hidden: true })}
    >
      <About reference={reference} />
      {notesOn(reference, notes, home, true)}
    </Panel>
  )
}

/** An opened reference on a phone: the design screen, with Approve over the picture. */
export function PhoneReference({
  references,
  reference,
  notes,
  home,
  onOpen,
  onApprove,
}: {
  references: Reference[]
  reference: Reference
  notes: ReferenceNotes
  home: string
  onOpen: (n: number) => void
  onApprove: (n: number, approved: boolean) => void
}) {
  const stage = (room: { width: number; height: number }, catching: boolean): ReactNode => (
    <div className="at-phone__reference" style={room}>
      <Whole
        key={reference.n}
        reference={reference}
        marks={notes.marks}
        onPin={catching ? notes.pin : null}
      />
      {!catching && (notes.draft === null || reference.picture === null) && (
        <Approve reference={reference} onApprove={onApprove} float />
      )}
    </div>
  )
  return (
    <PhoneDesign
      noun="reference"
      designs={references.map((one) => ({
        id: String(one.n),
        name: one.name,
        claim: lineOf(one),
      }))}
      on={String(reference.n)}
      onPick={(id) => onOpen(Number(id))}
      stage={stage}
      tabs={[
        { id: 'about', label: 'About', body: <About reference={reference} named={false} /> },
        {
          id: 'notes',
          label: 'Notes',
          count: notes.outstanding,
          // With a picture the line is asked for at its foot, where the pin landed.
          body: notesOn(reference, notes, home, reference.picture === null),
        },
      ]}
      pin={
        reference.picture === null
          ? null
          : {
              landed: notes.draft !== null,
              words: notes.draft?.words ?? '',
              onType: notes.type,
              onCommit: notes.commit,
              onDiscard: notes.discard,
            }
      }
    />
  )
}

// ## Words left without a reference

/**
 * Notes that were never written, on references the agent has since removed.
 *
 * On every screen until each is copied or thrown away: the reference was the only place that
 * showed them, and removing a study's last one takes its whole set off the page.
 */
export function StrandedNotes({
  stranded,
  onDrop,
  say,
}: {
  stranded: Stranded[]
  onDrop: (key: string) => void
  say: (words: string, tone?: 'done' | 'error') => void
}) {
  if (stranded.length === 0) return null
  return (
    <section className="at-stranded" aria-label="Notes never written">
      <b>Never written, and the reference is gone</b>
      {stranded.map(({ key, from, words }) => (
        <div key={key} className="at-stranded__one">
          <p>
            {words}
            <span>{from}</span>
          </p>
          <button
            type="button"
            className="at-btn at-btn--word"
            onClick={() =>
              void navigator.clipboard.writeText(`On ${from}: ${words}`).then(
                () => say('Copied the note'),
                () => say('Clipboard blocked — nothing was copied', 'error'),
              )
            }
          >
            copy
          </button>
          <button
            type="button"
            className="at-notes__icon"
            onClick={() => onDrop(key)}
            aria-label={`Throw away: ${words}`}
            title="Throw this note away"
          >
            <Icon name="close" size={10} />
          </button>
        </div>
      ))}
    </section>
  )
}

// ## A study that is only its references

/** Its card's three pictures and its count, where a study with rounds shows its designs. */
export function SetStrip({ references, most }: { references: Reference[] | null; most: number }) {
  return (references ?? [])
    .filter(({ picture }) => picture !== null)
    .slice(0, most)
    .map((reference) => (
      <div className="at-card__thumb" key={reference.n}>
        <Preview reference={reference} />
      </div>
    ))
}

/** What such a card counts, in the words a card with designs uses. */
export function SetCounts({ references }: { references: Reference[] | null }) {
  if (references === null) return <span>references</span>
  const { length } = references
  return (
    <span>
      {length} reference{length === 1 ? '' : 's'} ·{' '}
      {references.filter(({ approved }) => approved !== null).length} approved
    </span>
  )
}
