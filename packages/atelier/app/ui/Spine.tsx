import { Icon } from '@tiniestfox/kit/ui/icons'
import { Mark } from './Glyph'
import { Dropdown } from './header/Dropdown'
import { exported } from '../lib/exported'
import { useMenu } from '../lib/useMenu'
import type { IconName } from '@tiniestfox/kit/ui/icons'
import type { MenuOption } from './header/Cell'
import './spine.css'

/**
 * The column of destinations down the left edge, beside the header rather than
 * under it.
 *
 * This began as four cells that were horizontal: the wordmark, Worktree,
 * Catalogue and Collection. They came off the strip because the strip had run out
 * — measured at 1280 it wanted 1349px against 1222 available, and the one flexible
 * cell was absorbing the whole deficit and clipping its own text away while
 * `scrollWidth` reported health. Settled in `.atelier/2026-08/header-load/v2`;
 * `saved/side-rail.json` holds the values, and `notes/2026-08/the-spine.md` is the
 * argument including what this gives up.
 *
 * **Not a rail.** That word is spent, twice over, on the horizontal strips of tabs
 * below the header — `TabRail`, `PrimaryRail`, and `Header`'s `rail` slot — and a
 * second Rail meaning a column would make the axis unguessable from the name. A
 * spine runs down an edge and everything else hangs off it, which is also what
 * this does to the layout: it is the outermost thing on the page.
 *
 * Everything here is a **destination**, and nothing here changes what is on the
 * canvas. That division is what makes the column legible without labels — you do
 * not have to remember which of two icons is a viewport, because a viewport is
 * never in this column.
 */
export type SpineProps = {
  /**
   * Lit at the collection's front door, quiet inside a study — as the cell was.
   *
   * Deliberately not named `atIndex`: `main.tsx` has a state by that name meaning
   * *the URL carries no round and no design*, which is also true of the catalogue,
   * so wiring this to it lit Studies while you were standing in the catalogue. The
   * fact wanted here is the screen, `screen === 'index'`, which is what the cell
   * this replaced always read.
   */
  onIndex: () => void
  atCollection: boolean
  /** Zero hides the entry entirely, as the Catalogue cell did: most repos declare none. */
  catalogueCount: number
  catIndex: boolean
  onCatalogue: () => void
  /**
   * How many files are in `.atelier/proof/`, and whether you are looking at them.
   *
   * The proof used to be a section at the top of the collection, above the studies,
   * and it is a destination by the same rule everything else here is: it is a place,
   * not a property of what is on screen. Taking it off the collection also settles
   * something the section got wrong — the collection is the record, and the proof is
   * explicitly not part of it, so scratch had top billing on the one screen whose
   * whole subject is what was kept.
   *
   * **The count is drawn, and it is the only one in this column.** Nothing prunes a
   * proof, so the directory grows until someone empties it, and the section on the
   * collection was the only thing that ever mentioned one again. Behind an icon that
   * would be a loss; with a count on it, it is a gain — the number is on screen on
   * *every* screen rather than on the one you rarely return to, and it goes away by
   * itself when the last file is deleted. The catalogue gets no count for the
   * opposite reason: components are a fact about the repo and there is nothing to
   * act on.
   */
  proofCount: number
  atProof: boolean
  onProof: () => void
  /**
   * The other checkouts, or empty when there is nothing to choose between.
   *
   * Bottom of the column rather than top, and that is a change of meaning rather
   * than a change of position. In the strip it sat first because a checkout
   * contains a collection contains a study, and the strip read outside-in. A
   * column has no such reading, and what it does have is a bottom — where every
   * tool puts the thing that is about *your session* rather than about the
   * material. Picking one opens another origin in a new tab, which is the only
   * control here that does not navigate within the tool.
   */
  worktrees: MenuOption<string>[]
  worktree: string
  worktreeLabel: string
}

export function Spine({
  onIndex,
  atCollection,
  catalogueCount,
  catIndex,
  onCatalogue,
  proofCount,
  atProof,
  onProof,
  worktrees,
  worktree,
  worktreeLabel,
}: SpineProps) {
  const menu = useMenu()

  /*
   * An export has no collection to reach, no catalogue, no proof and no other
   * checkout, so every item here is gated off and what would be left is a 48px
   * column holding a
   * mark. That is the dead space the whole change exists to remove, so there is no
   * column: `.at-app` drops back to one grid track via `:has(> .at-spine)`, and the
   * exported document is laid out exactly as it was before the spine existed.
   */
  const places = exported === null
  if (!places && worktrees.length <= 1) return null

  return (
    <nav className="at-spine" ref={menu.ref} aria-label="Places">
      {/* The mark, not the wordmark. The word cost 123px of a cell to name the
          application you are already looking at; the mark is the one part of it
          doing work, which is standing for "all the way out".

          A link now, where `notes/2026-08/the-spine.md` said not a button. That
          bullet weighed the mark against the Studies item beneath and called the
          pair a route that looks like a choice; what it left out is that a mark
          going all the way out is the one gesture every tool teaches, so a dead
          mark is the choice that surprises. An anchor rather than a button
          because "all the way out" is an address — the bare URL — and a real
          href is what gives it a link's affordances: middle-click, cmd-click,
          the destination readable before you commit. A plain click stays inside
          the app, like every destination below. */}
      {places ? (
        <a
          className="at-spine__mark"
          href={location.pathname}
          title="Atelier · the collection"
          onClick={(event) => {
            // A modified click is the browser's — new tab, new window, save.
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            menu.close()
            onIndex()
          }}
        >
          <Mark />
        </a>
      ) : (
        // An export holds one round and no collection, so there is nowhere for
        // the mark to go — the same fact that gates every destination here.
        <span className="at-spine__mark">
          <Mark />
        </span>
      )}

      {/*
        Every destination below closes the menu as well as navigating, and that is
        not belt-and-braces. `useMenu` exempts everything inside the element holding
        its ref — which is this whole column, so that a click on the menu itself is
        not a click outside it — and these are inside it as well. Without the close,
        going to the collection with the checkout list open left the list hanging
        over the screen you had just moved to.
      */}

      {/* Gone in an export, which holds one round and has no collection to reach. */}
      {places && (
        <Item
          icon="home"
          name="Studies"
          hint="The collection"
          on={atCollection}
          onClick={() => {
            menu.close()
            onIndex()
          }}
        />
      )}

      {places && catalogueCount > 0 && (
        <Item
          icon="blocks"
          name="Components"
          hint="The catalogue"
          on={catIndex}
          onClick={() => {
            menu.close()
            onCatalogue()
          }}
        />
      )}

      {/* Last, and the one that comes and goes most. A repo has a collection and it
          has a source tree; this exists only while there is something in
          `.atelier/proof/`, which is the whole signal — an extra destination appears
          when there is scratch lying around, and vanishes when it is cleared. */}
      {places && proofCount > 0 && (
        <Item
          icon="file"
          name="Proofs"
          hint="The proof directory"
          count={proofCount}
          on={atProof}
          onClick={() => {
            menu.close()
            onProof()
          }}
        />
      )}

      <span className="at-spine__gap" />

      {worktrees.length > 1 && (
        <div className="at-spine__slot">
          <Item
            icon="worktree"
            name={worktreeLabel}
            hint="This checkout"
            on={menu.open === 'worktree'}
            onClick={() => menu.toggle('worktree')}
          />
          {/* No wrapper. `Dropdown` positions itself, so a positioned box around it
              only gives it something new to hang below — `spine.css` re-points the
              menu instead, sideways and bottom-aligned to this slot.

              Nothing to do on select but close: every row that goes anywhere is a
              link, and the browser is already taking it there — in a new tab, so
              this gallery stays where it was. */}
          {menu.open === 'worktree' && (
            <Dropdown options={worktrees} value={worktree} onSelect={() => menu.close()} />
          )}
        </div>
      )}
    </nav>
  )
}

/**
 * One destination: a glyph, and the words only a pointer or a screen reader sees.
 *
 * `title` and `aria-label` carry different strings on purpose. The title is what
 * the icon means plus what it currently says — *This checkout ·
 * spike/try-the-other-gutter* — because a 13px branch glyph tells you the kind of
 * thing and not which one. The label is the destination alone, since a screen
 * reader is reading a list of places and not a tooltip.
 *
 * `count` is the exception to that split, and it goes in both: a badge is the
 * visible half and there is no second place for a screen reader to read it from.
 */
function Item({
  icon,
  name,
  hint,
  on,
  count,
  onClick,
}: {
  icon: IconName
  name: string
  hint: string
  on?: boolean
  count?: number
  onClick: () => void
}) {
  const said = count === undefined ? name : `${name} · ${count}`
  return (
    <button
      type="button"
      className="at-spine__item"
      data-on={on || undefined}
      title={`${hint} · ${said}`}
      aria-label={said}
      aria-pressed={Boolean(on)}
      onClick={onClick}
    >
      <Icon name={icon} size={15} />
      {count !== undefined && <span className="at-spine__count">{count}</span>}
    </button>
  )
}
