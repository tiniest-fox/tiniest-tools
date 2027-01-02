// # A round's build, on screen
//
// How a built gallery says a round is not simply current: waiting for its first build,
// rebuilding after an edit, or showing an older build because a newer one failed.
//
// An old picture never appears unmarked. Every frame of a round whose newer build failed
// carries a stamp saying when its picture is from, on every surface and at every size, and
// the round keeps one line, under the rails, for the error, its log and a copy for the
// agent. A round with no build yet shows each design by name rather than a grid of blanks.
// Drawn after the direction a design round settled on: stamped frames.

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { pictureUrl, type Picture } from '../lib/pictures'
import { clock, forAgent, type BuildState, type RoundBuild } from '../lib/built'
import './built.css'

// ## Marks

/** The spinner: a round is building, or waiting to. */
export function Spin() {
  return <span className="at-built-spin" aria-hidden="true" />
}

/** The cross: a round's newest build failed. */
export function Cross() {
  return (
    <span className="at-built-x" aria-hidden="true">
      <Icon name="close" size={10} />
    </span>
  )
}

/** What a round's tab carries: a cross after a failure, a spinner while it builds. */
export function BuildMark({ build }: { build: RoundBuild | null }): ReactNode {
  if (build === null || build.state === 'resting') return null
  return failed(build.state) ? <Cross /> : <Spin />
}

/** Whether a round's newest build failed, with or without a good one before it. */
function failed(state: BuildState): boolean {
  return state === 'staleFailed' || state === 'firstFailed'
}

// ## Frames

/** Where a frame sits, which decides how much its stamp says. */
export type Where = 'card' | 'grid' | 'focus'

/** A frame's place, from how it is drawn: operated, or a picture of some width. */
export function whereOf(interactive: boolean, shown: number): Where {
  if (interactive) return 'focus'
  return shown < 240 ? 'card' : 'grid'
}

/**
 * The stamp on a frame drawn from an older build: a word on a card, a sentence in focus.
 *
 * Only on a round whose newer build failed, or one rebuilding: a current round's frames
 * carry nothing.
 */
export function Stamp({ build, where }: { build: RoundBuild; where: Where }) {
  const bad = build.state === 'staleFailed'
  const good = build.unit.good
  const at = good === null ? '' : clock(good.at)
  const words = bad
    ? where === 'focus'
      ? `Last good build · ${at} · a newer build failed`
      : `${at} · not current`
    : 'rebuilding'
  return (
    <span
      className="at-built-stamp"
      data-where={where}
      data-bad={bad || undefined}
      title={where === 'card' ? words : undefined}
    >
      {bad ? <Cross /> : <Spin />}
      {where !== 'card' && <span>{words}</span>}
    </span>
  )
}

/**
 * A design with no build to draw: its picture stands in, faded and marked as building, or its
 * name where it has none, so the round is not a grid of blanks.
 *
 * Every placeholder of a round waits together, since the round is what is built. One of a
 * round at rest is its name alone: nothing is being built, so nothing says it is.
 */
export function Placeholder({
  build,
  name,
  where,
  picture = null,
  style,
}: {
  build: RoundBuild
  name: string | undefined
  where: Where
  picture?: { designId: string; of: Picture } | null
  style?: CSSProperties
}) {
  const bad = build.state === 'firstFailed'
  if (picture !== null && !bad) {
    return (
      <div className="at-built-standing" style={style}>
        <StandIn {...picture} where={where} />
      </div>
    )
  }
  // On a card only while it builds: a library of waiting studies is not a library of spinners.
  const spins = where === 'card' ? build.unit.started !== null : build.state !== 'resting'
  return (
    <div className="at-built-hole" data-where={where} data-bad={bad || undefined} style={style}>
      {name !== undefined && <b>{name}</b>}
      {(bad || spins) && (
        <span>
          {bad ? <Cross /> : <Spin />}
          {where !== 'card' && (bad ? 'not built — the round failed' : 'waiting for first build')}
        </span>
      )}
    </div>
  )
}

/** A design's picture over the box its live frame will fill, until that frame has drawn. */
export function StandIn({
  designId,
  of,
  where,
}: {
  designId: string
  of: Picture | null
  where: Where
}) {
  if (of === null) return null
  return (
    <>
      <img className="at-built-standin" src={pictureUrl(designId, of)} alt="" />
      <span className="at-built-stamp" data-where={where}>
        <Spin />
        <span>building</span>
      </span>
    </>
  )
}

// ## The round's line

/** Seconds since a moment, ticking while it is shown. */
function useSince(at: number | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (at === null) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [at])
  return at === null ? null : Math.max(0, Math.round((now - at) / 1000))
}

/** Where a pending round stands: building, or how many wait ahead of it. */
function standing(build: RoundBuild, since: number | null): string {
  const after =
    build.behind === 0 ? '' : ` — ${build.behind} round${build.behind === 1 ? '' : 's'} after it`
  if (build.unit.started !== null) return `started ${since ?? 0}s ago · building now${after}`
  return build.ahead === 0 ? 'next to build' : `waiting · ${build.ahead} ahead of it`
}

/**
 * The failing file: the directory is cut from its left, the file and line never.
 *
 * In focus the file alone, since the round is already named above it.
 */
function FilePath({ file, line, dir }: { file: string; line: number | null; dir: boolean }) {
  const cut = file.lastIndexOf('/')
  const folder = cut < 0 ? '' : file.slice(0, cut + 1)
  const name = `${file.slice(cut + 1)}${line === null ? '' : `:${line}`}`
  return (
    <span className="at-built-path" title={file}>
      {dir && folder !== '' && <span className="at-built-path__dir">&lrm;{folder}&lrm;</span>}
      <b>{name}</b>
    </span>
  )
}

/** The log, with the lines that name the failure in danger. */
function Log({ text, file }: { text: string; file: string | null }) {
  const name = file === null ? null : file.slice(file.lastIndexOf('/') + 1)
  return (
    <pre className="at-built-log">
      {text.split('\n').map((line, i) => (
        <span
          // The log is fixed text drawn once; its lines have no identity but their place.
          // oxlint-disable-next-line react/no-array-index-key
          key={i}
          data-hit={(name !== null && line.includes(name)) || line.startsWith('>') || undefined}
        >
          {line}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}

/** Copy the failure for an agent, and say so on the button for a moment. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <button
      type="button"
      className="at-built-btn"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true))
      }}
    >
      <Icon name={copied ? 'check' : 'copy'} size={12} />
      {copied ? 'Copied' : label}
    </button>
  )
}

/**
 * The round's one line, under the rails: quieter than a banner, because the frames already
 * say their pictures are old.
 *
 * Nothing at all for a round that is current, or in a gallery that is not built.
 */
export function RoundLine({
  build,
  name,
  focus,
}: {
  build: RoundBuild | null
  name: string
  focus: boolean
}) {
  const [open, setOpen] = useState(false)
  const since = useSince(build?.unit.started ?? null)
  if (build === null) return null

  // At rest only for the moment before this page's asking for it is heard.
  if (build.state === 'pending' || build.state === 'resting') {
    return (
      <div className="at-built-line">
        <Spin />
        <span>Building {name} for the first time</span>
        <span className="at-built-line__quiet">{standing(build, since)}</span>
      </div>
    )
  }
  if (build.state === 'rebuilding') {
    return (
      <div className="at-built-line">
        <Spin />
        <span>Rebuilding {name} after an edit</span>
      </div>
    )
  }

  const failure = build.unit.failure
  if (failure === null) return null
  return (
    <>
      <div className="at-built-line" data-bad>
        <Cross />
        <b className="at-built-line__what">
          {build.state === 'firstFailed'
            ? `${name} failed to build`
            : `Newer build failed ${clock(failure.at)}`}
        </b>
        {failure.file !== null && <FilePath file={failure.file} line={failure.line} dir={!focus} />}
        <span className="at-built-line__first">{failure.message}</span>
        <span className="at-spacer" />
        <button
          type="button"
          className="at-built-btn"
          data-on={open || undefined}
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
        >
          {open ? 'Hide log' : 'View log'}
        </button>
        <CopyButton text={forAgent(name, build.unit)} label={focus ? 'Copy' : 'Copy for agent'} />
      </div>
      {open && <Log text={failure.log} file={failure.file} />}
    </>
  )
}

/**
 * The library card's foot, for a study whose latest round is not current.
 *
 * Nothing for one not built, until its first build is under way: that is how most of a library
 * is, and opening one is all it takes.
 */
export function CardFoot({ build }: { build: RoundBuild | null }) {
  if (build === null || build.state === 'resting') return null
  if (build.state === 'pending' && build.unit.started === null) return null
  const good = build.unit.good
  const bad = failed(build.state)
  const words = bad
    ? good === null
      ? 'Never built'
      : `Pictures from ${clock(good.at)} · newer build failed`
    : build.state === 'pending'
      ? 'Building…'
      : 'Rebuilding…'
  return (
    <div className="at-built-foot" data-bad={bad || undefined}>
      {bad ? <Cross /> : <Spin />}
      <span>{words}</span>
    </div>
  )
}

// ## On a phone

/**
 * The round's line at phone width: the state, the failing file, and a Details button that
 * opens the log as a sheet.
 */
export function PhoneRoundLine({ build, name }: { build: RoundBuild | null; name: string }) {
  const [open, setOpen] = useState(false)
  if (build === null) return null
  const failure = build.unit.failure
  if (!failed(build.state) || failure === null) {
    return (
      <div className="at-built-phone">
        <div className="at-built-phone__row">
          <Spin />
          <span>
            {build.state === 'pending' || build.state === 'resting'
              ? `Building ${name} for the first time`
              : `Rebuilding ${name}`}
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="at-built-phone" data-bad>
      <div className="at-built-phone__row">
        <Cross />
        <b>
          {build.state === 'firstFailed'
            ? `${name} failed to build`
            : `Newer build failed ${clock(failure.at)}`}
        </b>
        <span className="at-spacer" />
        <button
          type="button"
          className="at-built-btn at-built-btn--tall"
          onClick={() => setOpen(true)}
        >
          Details
        </button>
      </div>
      {failure.file !== null && <FilePath file={failure.file} line={failure.line} dir={false} />}
      {open && (
        <div className="at-built-sheet" role="dialog" aria-label="Build log">
          <div className="at-built-sheet__head">
            <b>Build log</b>
            <span className="at-spacer" />
            <CopyButton text={forAgent(name, build.unit)} label="Copy for agent" />
            <button
              type="button"
              className="at-built-sheet__close"
              aria-label="Close the log"
              onClick={() => setOpen(false)}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <p className="at-built-sheet__first">{failure.message}</p>
          <Log text={failure.log} file={failure.file} />
        </div>
      )}
    </div>
  )
}
