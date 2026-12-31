import type { ReactNode } from 'react'
import {
  fileName,
  type ExportAnswer,
  type ExportChoice,
  type ExportDesign,
  type ExportTarget,
  type PublishCheck,
} from '../../lib/exporting'
import type { Held, HeldTarget } from '../../lib/held'
import { Icon } from '@tiniestfox/kit/ui/icons'

/**
 * What the export control says in each of its states, and nothing about how it
 * gets between them — that is `useExport.ts`. One component per state, so each
 * reads top to bottom as the thing on screen.
 *
 * The words are the ones the rounds settled: the choosing states, seen in all
 * four placements, and the result, seen in all three ways of keeping it. A
 * held result leads: while there is one, the menu shows it whatever phase the
 * choosing was in.
 */

/** Where the choosing is, before anything has been started. */
export type Phase =
  | { at: 'closed' }
  | { at: 'choose' }
  | { at: 'save'; differ: ExportDesign[] }
  | { at: 'publish' }
  | { at: 'failed'; error: string }

/**
 * The publish check, as the choosing state reads it: not asked yet, asked and
 * waiting, or answered. `blocked` is the reason R2 cannot be chosen, and the
 * bucket and key are what the confirmation names.
 */
export type Check = PublishCheck | 'asking'

export type Verbs = {
  setChoice: (choice: ExportChoice) => void
  start: () => void
  saveThen: (differ: ExportDesign[]) => void
  skipSave: () => void
  publish: () => void
  back: () => void
  cancel: () => void
  /** Clear the held result and land on the choosing form. */
  fresh: () => void
  /** Clear the held result and close. */
  dismiss: () => void
  /** Save the file again. The name is given: a fetched blob has no name of its own. */
  again: (href: string, name: string) => void
  copy: (text: string, label: string) => void
}

function Head({
  kicker,
  title,
  sub,
  tone,
}: {
  kicker: string
  title: string
  sub?: string
  tone?: 'warn' | 'done'
}) {
  return (
    <div className="at-export__head">
      <span className="at-export__kicker" data-tone={tone}>
        {kicker}
      </span>
      <b>{title}</b>
      {sub && <small>{sub}</small>}
    </div>
  )
}

function Actions({
  primary,
  onPrimary,
  words,
  note,
}: {
  primary?: string
  onPrimary?: () => void
  words: [string, () => void][]
  note?: string | null
}) {
  return (
    <div className="at-export__actions">
      {note && <p className="at-export__note">{note}</p>}
      {(primary || words.length > 0) && (
        <div className="at-export__row">
          {primary && (
            <button type="button" className="at-btn at-btn--primary" onClick={onPrimary}>
              {primary}
            </button>
          )}
          <span className="at-export__words">
            {words.map(([word, act]) => (
              <button key={word} type="button" className="at-btn at-btn--word" onClick={act}>
                {word}
              </button>
            ))}
          </span>
        </div>
      )}
    </div>
  )
}

function Tick({
  on,
  inert,
  name,
  note,
  onClick,
}: {
  on: boolean
  inert?: boolean
  name: string
  note: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="at-export__tick"
      data-on={on || undefined}
      data-inert={inert || undefined}
      onClick={inert ? undefined : onClick}
    >
      <span className="at-export__box">{on && <Icon name="check" size={10} />}</span>
      <span className="at-export__tick-name">{name}</span>
      <span className="at-export__tick-note">{note}</span>
    </button>
  )
}

/** A value to be taken away — the link, the password — with its verbs beside it. */
function Secret({
  label,
  value,
  verbs,
}: {
  label: string
  value: string
  verbs: [string, () => void][]
}) {
  return (
    <div className="at-export__field">
      <span className="at-export__label">{label}</span>
      <div className="at-export__secret">
        <span>{value}</span>
        <span className="at-export__secret-verbs">
          {verbs.map(([word, act]) => (
            <button key={word} type="button" className="at-btn at-btn--word" onClick={act}>
              {word}
            </button>
          ))}
        </span>
      </div>
    </div>
  )
}

/** The designs going out at values other than the ones on screen, as a sentence. */
function unsavedLine(differ: ExportDesign[]): string | null {
  if (differ.length === 0) return null
  const names = differ.map((v) => v.name)
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${list} ${names.length === 1 ? 'has' : 'have'} unsaved moves`
}

function Choosing({
  target,
  choice,
  check,
  differ,
  verbs,
}: {
  target: ExportTarget
  choice: ExportChoice
  check: Check | null
  differ: ExportDesign[]
  verbs: Verbs
}) {
  /*
   * Dimmed with the reason under it rather than removed, which is what the round
   * saved (`blocked: dim`) and what the panel's design argues for
   * a control that comes back — logging in to wrangler is a step away.
   */
  const blocked = check === null || check === 'asking' ? 'Checking wrangler…' : check.blocked
  const publishing = choice.r2 && blocked === null
  return (
    <>
      <Head kicker="Export" title={target.title} sub={target.sub} />
      <div className="at-export__section">
        {target.alone ? (
          <p className="at-export__line">
            Goes out on its own at its saved values — no round beside it, no panel.
          </p>
        ) : (
          <div className="at-export__field">
            <span className="at-export__label">The reader gets</span>
            <div className="at-export__seg">
              <button
                type="button"
                data-on={!choice.tweakable || undefined}
                onClick={() => verbs.setChoice({ ...choice, tweakable: false })}
              >
                Read-only
              </button>
              <button
                type="button"
                data-on={choice.tweakable || undefined}
                onClick={() => verbs.setChoice({ ...choice, tweakable: true })}
              >
                Tweakable
              </button>
            </div>
          </div>
        )}
        <Tick
          on={choice.sealed}
          name="Seal with a password"
          note="Four words, shown when the export is done."
          onClick={() => verbs.setChoice({ ...choice, sealed: !choice.sealed })}
        />
        <Tick
          on={publishing}
          inert={blocked !== null}
          name="Publish to R2"
          note={blocked ?? 'A link instead of a download.'}
          onClick={() => verbs.setChoice({ ...choice, r2: !choice.r2 })}
        />
      </div>
      <Actions
        primary={publishing ? 'Publish…' : 'Export'}
        onPrimary={verbs.start}
        words={[['cancel', verbs.cancel]]}
        note={unsavedLine(differ)}
      />
    </>
  )
}

function SaveFirst({
  target,
  differ,
  verbs,
}: {
  target: ExportTarget
  differ: ExportDesign[]
  verbs: Verbs
}) {
  return (
    <>
      <Head kicker="Save first?" title={target.title} sub={target.sub} />
      <div className="at-export__section">
        <p className="at-export__line">
          The file carries saved values. On screen, {differ.length === 1 ? 'this' : 'these'} differ
          from what is saved:
        </p>
        <ul className="at-export__list">
          {differ.map((design) => (
            <li key={design.id}>
              <span className="at-export__dot" />
              <span>{design.name}</span>
              <small>saved/{design.slug}.json</small>
            </li>
          ))}
        </ul>
      </div>
      <Actions
        primary="Save and export"
        onPrimary={() => verbs.saveThen(differ)}
        words={[
          ['export saved', verbs.skipSave],
          ['cancel', verbs.cancel],
        ]}
      />
    </>
  )
}

function Publishing({
  target,
  choice,
  check,
  verbs,
}: {
  target: ExportTarget
  choice: ExportChoice
  check: PublishCheck
  verbs: Verbs
}) {
  return (
    <>
      <Head kicker="Publish to R2?" title={target.title} sub={target.sub} />
      <div className="at-export__section">
        <dl className="at-export__facts">
          <dt>Bucket</dt>
          <dd>{check.bucket ?? 'none yet — publishing creates one in your account'}</dd>
          <dt>Key</dt>
          <dd>{check.key}</dd>
          <dt>Sealed</dt>
          <dd data-tone={choice.sealed ? undefined : 'warn'}>
            {choice.sealed
              ? 'yes — the link asks for the password'
              : 'no — anyone with the link can read it'}
          </dd>
        </dl>
      </div>
      <Actions
        primary="Publish"
        onPrimary={verbs.publish}
        words={[
          ['back', verbs.back],
          ['cancel', verbs.cancel],
        ]}
      />
    </>
  )
}

/**
 * The held result: what the most recent export was for, and how it stands.
 *
 * Every state names what it exported in its own head, because the screen
 * behind it may be about something else entirely — `elsewhere` says so in
 * words on a waiting one, where the build is the thing a person would wonder
 * about. Done and failed offer `new export` beside `dismiss`; waiting offers
 * neither, and says why.
 */
function Waiting({
  target,
  elsewhere,
  leave,
}: {
  target: HeldTarget
  elsewhere: boolean
  leave: (() => void) | undefined
}) {
  return (
    <>
      <Head kicker="Exporting" title={target.title} sub={target.sub} />
      <div className="at-export__section">
        <div className="at-export__bar" />
        <p className="at-export__line">
          Building the file. A few seconds, longer when a design is rendered by the host.
          {elsewhere && ' Started from another screen, and it keeps going from here.'}
        </p>
      </div>
      <Actions
        words={leave === undefined ? [] : [['close', leave]]}
        note="Nothing else can export until this finishes, and it cannot be dismissed until it does."
      />
    </>
  )
}

function Done({
  target,
  answer,
  verbs,
}: {
  target: HeldTarget
  answer: ExportAnswer
  verbs: Verbs
}) {
  const name = fileName(answer.file)
  const { download } = answer
  const again: [string, () => void][] =
    download === null ? [] : [['download again', () => verbs.again(download, name)]]
  return (
    <>
      <Head kicker="Exported" tone="done" title={target.title} sub={target.sub} />
      <div className="at-export__section">
        <p className="at-export__file">
          <span>{name}</span>
          <small>{answer.kb} KB</small>
        </p>
        {answer.url !== null ? (
          <Secret
            label="Link"
            value={answer.url}
            verbs={[
              ['copy', () => verbs.copy(answer.url ?? '', 'the link')],
              ['open', () => window.open(answer.url ?? '', '_blank', 'noopener')],
            ]}
          />
        ) : (
          <p className="at-export__line">
            Downloaded. A copy stays in <code>.atelier/.exports/</code>.
          </p>
        )}
        {answer.password !== null && (
          <>
            <Secret
              label="Password"
              value={answer.password}
              verbs={[['copy', () => verbs.copy(answer.password ?? '', 'the password')]]}
            />
            <p className="at-export__note">Shown here only. Exporting again makes a new one.</p>
          </>
        )}
        {/* The one way this file differs from a React-only one, said once, as the
            command says it: these fragments will not follow a knob. */}
        {answer.fixed.length > 0 && (
          <p className="at-export__note">
            Remote fragments inside, fixed at the values they were captured at —{' '}
            {answer.fixed.join(', ')}.
          </p>
        )}
      </div>
      <Actions words={[...again, ['new export', verbs.fresh], ['dismiss', verbs.dismiss]]} />
    </>
  )
}

function Failed({
  target,
  error,
  held,
  verbs,
}: {
  target: HeldTarget
  error: string
  /** A failure before anything started — the unsaved check, a save — is not held, and has nothing to clear. */
  held: boolean
  verbs: Verbs
}) {
  return (
    <>
      <Head kicker="Export failed" tone="warn" title={target.title} sub={target.sub} />
      <div className="at-export__section">
        {/* The whole message, wrapped rather than scrolled sideways. */}
        <pre className="at-export__error">{error}</pre>
      </div>
      <Actions
        words={[
          ['copy message', () => verbs.copy(error, 'the message')],
          ...(held ? [['new export', verbs.fresh] as [string, () => void]] : []),
          ['dismiss', held ? verbs.dismiss : verbs.cancel],
        ]}
      />
    </>
  )
}

export type ExportMenuProps = {
  /** What this screen would export. */
  target: ExportTarget
  /** The most recent export, until it is dismissed. Leads whenever there is one. */
  held: Held | null
  phase: Phase
  choice: ExportChoice
  check: Check | null
  /** What the choosing state warns about, asked when the menu opened. */
  differ: ExportDesign[]
  verbs: Verbs
  /**
   * Shuts the menu over a build that carries on, for one that covers the screen. The
   * desk's hangs beside the page and is left by clicking anywhere else, so it says none.
   */
  leave?: () => void
}

export function ExportMenu({
  target,
  held,
  phase,
  choice,
  check,
  differ,
  verbs,
  leave,
}: ExportMenuProps): ReactNode {
  if (held !== null) {
    switch (held.at) {
      case 'waiting':
        return (
          <Waiting target={held.target} elsewhere={held.target.ref !== target.ref} leave={leave} />
        )
      case 'done':
        return <Done target={held.target} answer={held.answer} verbs={verbs} />
      case 'failed':
        return <Failed target={held.target} error={held.error} held verbs={verbs} />
      default:
        return null
    }
  }
  switch (phase.at) {
    case 'closed':
      return null
    case 'choose':
      return (
        <Choosing target={target} choice={choice} check={check} differ={differ} verbs={verbs} />
      )
    case 'save':
      return <SaveFirst target={target} differ={phase.differ} verbs={verbs} />
    case 'publish':
      // Unreachable while the check is unanswered: `start` only goes here once
      // `publishing` holds, and that needs an answer. The fallback is for the type.
      return check === null || check === 'asking' ? null : (
        <Publishing target={target} choice={choice} check={check} verbs={verbs} />
      )
    case 'failed':
      return (
        <Failed
          target={{ ref: target.ref, title: target.title, sub: target.sub }}
          error={phase.error}
          held={false}
          verbs={verbs}
        />
      )
    default:
      return null
  }
}
