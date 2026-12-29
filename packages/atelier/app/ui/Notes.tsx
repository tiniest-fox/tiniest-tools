import { useEffect, useRef, useState } from 'react'
import { exported } from '../lib/exported'
import type { Note } from '../lib/notes'
import type { PinNamed } from '../lib/pin'
import { Icon } from '@tiniestfox/kit/ui/icons'
import './notes.css'

/**
 * The round's notes, and the pass being written into them.
 *
 * This is the Worklist design built, at the values it was
 * saved with. Three of those values answered questions rather than expressing taste
 * and each one shows up here as an absence:
 *
 * - **no attribution on a note.** Who wrote a line does not matter — `SKILL.md`
 *   already says nobody remembers who said which — while who *ticked* it does, so
 *   the actor appears on the mark and nowhere else.
 * - **the brief is not on top.** The paragraph that opens every real `notes.md`
 *   would take four lines of a three-hundred-pixel panel to say what `atelier brief`
 *   already prints. It is still in the file; it is not in the way.
 * - **addressed folds to a count.** Not hidden — folded, because *what is left* is
 *   the question this panel exists to answer at a glance.
 *
 * What it costs is the chronology, and that is the honest trade rather than an
 * oversight: reordering by state means the panel can no longer tell you what was
 * said in what order. `atelier brief` still can, and does.
 */
export function Notes({
  notes,
  pending,
  draft,
  orphans,
  busy,
  round,
  onType,
  onCommit,
  onDiscard,
  onDrop,
  onToggle,
  onCopy,
  onWrite,
}: {
  notes: Note[]
  /** Committed to the pass, not yet in the file. */
  pending: {
    key: string
    words: string
    pin: PinNamed
    /** Why it no longer points where it was put, in words. */
    lost?: string | null
  }[]
  /** Resolved and waiting for its words. Null when nothing is being written. */
  draft: Drafting | null
  /** Note indices whose element the frame could not find. Derived, never set. */
  orphans: number[]
  busy: boolean
  /** The round the notes belong to, or a reference, which keeps notes the same way. */
  round: string | null
  /** Hears every change to the draft, for a caller that keeps its words. */
  onType?: (words: string) => void
  onCommit: (words: string) => void
  onDiscard: () => void
  onDrop: (key: string) => void
  onToggle: (index: number, addressed: boolean) => void
  onCopy: () => void
  onWrite: () => void
}) {
  /*
   * The fold, opened.
   *
   * It has to open, and the first cut did not — a `▸` that does nothing is a
   * promise the row cannot keep, and with the addressed rows unreachable there was
   * no way back from a tick at all. Ticking is the one mutable thing about a
   * written note, so it has to be reversible; a mis-tick is otherwise permanent.
   *
   * Shut by default, because *what is left* is the question the panel exists to
   * answer and the record is the longer thing behind it.
   */
  const [showDone, setShowDone] = useState(false)
  /*
   * An export is a record rather than a workspace: the notes were baked in at build
   * time and there is no server to mark one against. So the ticks and the write are
   * gone, and Copy stays — the one action that never needed either.
   */
  const frozen = exported !== null

  const open = notes.filter((note) => note.addressed === null)
  const done = notes.filter((note) => note.addressed !== null)
  // The pass counts toward what is outstanding, because it is: those words exist and
  // nobody has dealt with them. Counting only the file would have the number drop
  // when you pin something, which is the wrong direction.
  const outstanding = open.length + pending.length

  return (
    /*
     * No shell of its own — `Panel` owns the card, and this is one of the two
     * things that go in it. The count stays, because it is what this content is
     * *about*: the panel's own head says where the card is, not what is in it.
     */
    <div className="at-notes">
      {/*
       * The round, not the count.
       *
       * The tab strip above already says `NOTES · 3`, so a header repeating it was
       * the same number twice twenty pixels apart. What is *not* said anywhere else
       * is which round these belong to — and that is worth a line, because notes are
       * per round while the panel is open on a design, so half of what is listed is
       * usually about something you are not looking at. The Tweaks tab names its
       * design in the same slot; this is the same statement about the other tab.
       */}
      <header className="at-notes__head">
        <b className="at-notes__where">{round ?? 'this round'}</b>
      </header>

      <div className="at-notes__list">
        {draft !== null && (
          <Draft pin={draft} onType={onType} onCommit={onCommit} onDiscard={onDiscard} />
        )}

        {/* The pass: written by you, not yet in the file, and the only rows with an
            × on them. A pending pin is a draft and may be dropped; a written one is
            a snapshot and may only be ticked. That is the whole difference between
            the two halves of this list, and it is drawn rather than explained. */}
        {pending.map((one) => (
          <div className="at-notes__row at-notes__row--pending" key={one.key}>
            <span className="at-notes__pip" title="not written yet" />
            <div className="at-notes__body">
              <p className="at-notes__words">{one.words}</p>
              <p className="at-notes__anchor">
                <code>{one.pin.element}</code>
                {one.pin.text !== null && (
                  <span className="at-notes__quote">“{clip(one.pin.text)}”</span>
                )}
              </p>
              {one.lost != null && <p className="at-notes__orphan">{one.lost}</p>}
            </div>
            <button
              type="button"
              className="at-notes__icon"
              onClick={() => onDrop(one.key)}
              title="Drop this pin"
            >
              <Icon name="close" size={10} />
            </button>
          </div>
        ))}

        {open.map((note) => (
          <Row
            key={note.index}
            note={note}
            orphaned={orphans.includes(note.index)}
            onToggle={onToggle}
            frozen={frozen}
          />
        ))}

        {/* Folded, not hidden. The count is there so you know the record is longer
            than the work, which is the thing a worklist otherwise makes you forget. */}
        {done.length > 0 && (
          <button
            type="button"
            className="at-notes__done"
            aria-expanded={showDone}
            onClick={() => setShowDone((was) => !was)}
          >
            {showDone ? '▾' : '▸'} {done.length} addressed
          </button>
        )}

        {/* Dimmed, and still tickable — which is the point of opening it. Everything
            else in this chrome uses a dim row for *dealt with*, so it is the right
            treatment here and the wrong one for an orphan, which says so in words. */}
        {showDone &&
          done.map((note) => (
            <div className="at-notes__row at-notes__row--done" key={note.index}>
              <Row
                note={note}
                orphaned={orphans.includes(note.index)}
                onToggle={onToggle}
                bare
                frozen={frozen}
              />
            </div>
          ))}
      </div>

      {/*
       * One action, and which one depends on whether there is anything unwritten.
       *
       * There were two — a Copy that took the pending pins and a Copy prompt that
       * took a sentence pointing at the round — which is a distinction between the
       * content and a pointer at it that no label could carry, and the second was
       * the Prompt header cell built again. Now Copy takes the instruction *and* the
       * items, so there is nothing to choose between.
       */}
      <footer className="at-notes__foot">
        {!frozen && pending.length > 0 ? (
          <>
            <button
              type="button"
              className="at-btn at-btn--primary"
              onClick={onWrite}
              disabled={busy || round === null}
              title={
                round === null ? 'No round to write notes into' : `Append to ${round}/notes.md`
              }
            >
              {busy ? 'Writing…' : `Write ${pending.length}`}
            </button>
            <span className="at-notes__verbs">
              <button type="button" className="at-btn at-btn--word" onClick={onCopy}>
                copy
              </button>
            </span>
          </>
        ) : (
          /* Nothing to write, so copying is the only thing left to do — and the
             thing you would do it for is handing the round on. It leads. */
          <button
            type="button"
            className="at-btn at-btn--primary"
            onClick={onCopy}
            disabled={outstanding === 0}
            title="Copy the outstanding notes, with a line telling an agent to address them"
          >
            Copy
          </button>
        )}
      </footer>
    </div>
  )
}

/**
 * What a draft is on. A caller that keeps the words hands them back in with it, and says by
 * `aim` when it is for another place, or that nothing was clicked to ask for it.
 */
type Drafting = PinNamed & { words?: string; aim?: string }

/**
 * The composer, in the panel, focused the moment a point resolves.
 *
 * Its own component because it owns the only text state here, and because a draft is
 * a different kind of thing from every row under it: it is not in the file, it has
 * no tick, and it leaves by being committed or dropped rather than by being dealt
 * with.
 *
 * Where the words are kept, nothing typed is lost by leaving: Escape only lets go of the
 * keyboard, and throwing them away is the × beside them.
 */
function Draft({
  pin,
  onType,
  onCommit,
  onDiscard,
}: {
  pin: Drafting
  onType: ((words: string) => void) | undefined
  onCommit: (words: string) => void
  onDiscard: () => void
}) {
  const [typed, setTyped] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const words = pin.words ?? typed
  const keeps = onType !== undefined && words.trim() !== ''
  /** Whether it opened on words left here earlier, which nobody has just clicked for. */
  const returning = useRef(keeps)

  // The point of the mode is to type immediately after clicking. Anything else is a
  // click, a reach for the panel, and a second click before the thought arrives.
  useEffect(() => {
    if (pin.aim !== '' && !returning.current) field.current?.focus()
    returning.current = false
  }, [pin.aim])

  return (
    <div className="at-notes__draft">
      <p className="at-notes__anchor">
        <code>{pin.element}</code>
        {pin.text !== null && <span className="at-notes__quote">“{clip(pin.text)}”</span>}
        {keeps && (
          <button
            type="button"
            className="at-notes__icon"
            onClick={onDiscard}
            aria-label="Throw this note away"
            title="Throw this note away"
          >
            <Icon name="close" size={10} />
          </button>
        )}
      </p>
      <input
        ref={field}
        className="at-notes__field"
        value={words}
        placeholder="What about it?"
        enterKeyHint="done"
        onChange={(event) => {
          setTyped(event.target.value)
          onType?.(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            if (words.trim() !== '') onCommit(words)
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            if (onType !== undefined) event.currentTarget.blur()
            if (!keeps) onDiscard()
          }
        }}
      />
    </div>
  )
}

function Row({
  note,
  orphaned,
  onToggle,
  bare = false,
  frozen = false,
}: {
  note: Note
  orphaned: boolean
  onToggle: (index: number, addressed: boolean) => void
  /** Already inside a row — the opened fold supplies its own, to carry the dimming. */
  bare?: boolean
  /** Read-only, in an export. The state is still shown; it just cannot be moved. */
  frozen?: boolean
}) {
  return (
    <div className={bare ? 'at-notes__inner' : 'at-notes__row'}>
      {/* Shown either way — an addressed note reads as addressed in a file somebody
          else opens — but only operable where there is somewhere to write it. */}
      {frozen ? (
        <span
          className="at-notes__tick"
          data-frozen={note.addressed !== null || undefined}
          aria-hidden
        />
      ) : (
        <button
          type="button"
          className="at-notes__tick"
          aria-pressed={note.addressed !== null}
          onClick={() => onToggle(note.index, note.addressed === null)}
          title={note.addressed === null ? 'Mark addressed' : 'Put it back'}
        />
      )}
      <div className="at-notes__body">
        <p className="at-notes__words" title={note.text}>
          {note.text}
        </p>
        {/* Whose tick it is. An agent's is a claim you may want to check; yours is a
            fact — `notes/2026-08/a-note-that-can-be-done.md`. Only ever shown on a
            note that has one, which is why authorship of the *words* stays absent. */}
        {note.addressed !== null && (
          <p className="at-notes__by">
            {note.addressed.by === 'agent' ? 'agent says done' : 'you marked done'}
          </p>
        )}
        {/*
         * Said in words and in the warning colour, never by dimming the row. A dim
         * row is what *dealt with* looks like everywhere else here, and an orphan is
         * the opposite of dealt with: still asking for something, and no longer able
         * to say where. Confusing the two would cost somebody the work.
         */}
        {orphaned && (
          <p className="at-notes__orphan">the design moved — this points at nothing now</p>
        )}
      </div>
    </div>
  )
}

const clip = (text: string) => (text.length > 30 ? `${text.slice(0, 29)}…` : text)
