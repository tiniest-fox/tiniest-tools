import type { Claim, Stage } from '../view/model.ts'
import { Carried } from './evidence.tsx'
import { FigureView } from './figure.tsx'
import { Icon } from './glyphs.tsx'
import { HUE, Rich } from './rich.tsx'

/*
 * A stage, as the stage round settled it (`.atelier/2026-09/stage-rows/2026-09-24-final/`):
 * a quiet address and "Stage n of m", a serif title, its line, an optional figure, then
 * its claims. The address is the element's id. A stage with no children has no claims to
 * list, so it opens out in place, as the drawer round drew it: its detail, notes and
 * files under its head, and nothing to click into.
 *
 * A stage's headline, exposes and pages are in the model and `read` prints them, but the
 * page does not draw them yet: no round has placed them, and the person chose to leave
 * them out rather than guess.
 *
 * Phone sizes key off the stage's own width (`@container`), not the viewport, so a stage
 * drawn narrow on a wide screen still reads as it does on a phone.
 */

/** Opens a screen by its id: a claim's drawer, over the surface the claim is drawn on. */
export type OpenScreen = (screen: string) => void

/** One icon per note kind, a number only when a kind repeats, then the files. */
function Evidence({ claim }: { claim: Claim }) {
  if (claim.notes.length === 0 && claim.files === 0) return null
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-meta text-muted">
      {claim.notes.map((n) => (
        <span
          key={n.kind}
          title={`${n.count} ${n.kind}${n.count === 1 ? '' : 's'}`}
          className="inline-flex items-center gap-0.75"
        >
          <span className={HUE[n.kind]}>
            <Icon name={n.kind} />
          </span>
          {n.count > 1 && <span className="text-ink">{n.count}</span>}
        </span>
      ))}
      {claim.files > 0 && (
        <span
          title={`${claim.files} ${claim.files === 1 ? 'file' : 'files'} changed`}
          className={`inline-flex items-center gap-1 ${claim.notes.length > 0 ? 'ml-1' : ''}`}
        >
          <Icon name="page" size={13} />
          <span>{claim.files}</span>
        </span>
      )}
    </div>
  )
}

/**
 * A claim is a button: the whole row opens it, and Enter and Space come with the element.
 * The claim whose drawer is open sits on `raised`, as hover does: no coral, no bar.
 */
function ClaimView({
  claim,
  current,
  onOpen,
}: {
  claim: Claim
  current: boolean
  onOpen: OpenScreen
}) {
  return (
    <button
      type="button"
      data-claim={claim.address}
      aria-current={current ? 'true' : undefined}
      onClick={() => onOpen(claim.opens)}
      className={`flex w-full cursor-pointer items-start gap-3 border-t border-rule py-3 pr-2 pl-3 text-left hover:bg-raised @xl:py-3.5 @xl:pr-2.5 ${current ? 'bg-raised' : ''}`}
    >
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 font-mono text-tag text-muted">{claim.address}</div>
        <div className="leading-[1.4] font-semibold">
          <Rich text={claim.title} />
        </div>
        {claim.line !== null && (
          <p className="mt-1 text-sentence">
            <Rich text={claim.line} />
          </p>
        )}
        <Evidence claim={claim} />
      </div>
      <span className="pt-0.75">
        <Icon name="chevron" />
      </span>
    </button>
  )
}

/**
 * `current` is the screen open over the surface this stage is drawn on, so the claim that
 * opened it can be marked.
 */
export function StageView({
  stage,
  current,
  onOpen,
}: {
  stage: Stage
  current: string | null
  onOpen: OpenScreen
}) {
  return (
    <section className="@container" data-stage={stage.address}>
      <header>
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-tag text-muted">{stage.address}</span>
          <span className="font-mono text-label text-muted uppercase">
            Stage {stage.n} of {stage.of}
          </span>
        </div>
        <h3 className="mt-1.5 font-serif text-stage-phone font-medium @xl:text-stage">
          <Rich text={stage.title} />
        </h3>
        {stage.line !== null && (
          <p className="mt-1.5">
            <Rich text={stage.line} />
          </p>
        )}
      </header>
      {stage.figure !== null && (
        <div className="mt-4.5">
          <FigureView figure={stage.figure} />
        </div>
      )}
      {stage.claims.length > 0 ? (
        <div className={`border-b border-rule ${stage.figure === null ? 'mt-4' : 'mt-5.5'}`}>
          {stage.claims.map((c) => (
            <ClaimView key={c.id} claim={c} current={c.opens === current} onOpen={onOpen} />
          ))}
        </div>
      ) : (
        <Carried id={stage.id} blocks={stage.blocks} notes={stage.notes} files={stage.files} />
      )}
    </section>
  )
}
