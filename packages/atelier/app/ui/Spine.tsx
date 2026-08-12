import { Glyph, Mark } from './Glyph'
import { Dropdown } from './header/Dropdown'
import { exported } from '../lib/exported'
import { useMenu } from '../lib/useMenu'
import type { GlyphName } from './Glyph'
import type { MenuOption } from './header/Cell'
import './spine.css'

/**
 * The column of destinations down the left edge, beside the header rather than
 * under it.
 *
 * Four cells used to be here and were horizontal: the wordmark, Worktree,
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
   * The other checkouts, or empty when there is nothing to choose between.
   *
   * Bottom of the column rather than top, and that is a change of meaning rather
   * than a change of position. In the strip it sat first because a checkout
   * contains a collection contains a study, and the strip read outside-in. A
   * column has no such reading, and what it does have is a bottom — where every
   * tool puts the thing that is about *your session* rather than about the
   * material. Picking one leaves this gallery for another origin, which is the
   * only control here that does not navigate within the tool.
   */
  worktrees: MenuOption<string>[]
  worktree: string
  worktreeLabel: string
  onWorktree: (root: string) => void
}

export function Spine({
  onIndex,
  atCollection,
  catalogueCount,
  catIndex,
  onCatalogue,
  worktrees,
  worktree,
  worktreeLabel,
  onWorktree,
}: SpineProps) {
  const menu = useMenu()

  /*
   * An export has no collection to reach, no catalogue and no other checkout, so
   * every item here is gated off and what would be left is a 48px column holding a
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
          doing work, which is standing for "all the way out". */}
      <span className="at-spine__mark">
        <Mark />
      </span>

      {/*
        Both close the menu as well as navigating, and that is not belt-and-braces.
        `useMenu` exempts everything inside the element holding its ref — which is
        this whole column, so that a click on the menu itself is not a click
        outside it — and these two are inside it as well. Without the close, going
        to the collection with the checkout list open left the list hanging over the
        screen you had just moved to.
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

      <span className="at-spine__gap" />

      {worktrees.length > 1 && (
        <div className="at-spine__slot">
          <Item
            icon="branch"
            name={worktreeLabel}
            hint="This checkout"
            on={menu.open === 'worktree'}
            onClick={() => menu.toggle('worktree')}
          />
          {/* No wrapper. `Dropdown` positions itself, so a positioned box around it
              only gives it something new to hang below — `spine.css` re-points the
              menu instead, sideways and bottom-aligned to this slot. */}
          {menu.open === 'worktree' && (
            <Dropdown
              options={worktrees}
              value={worktree}
              onSelect={(root) => {
                onWorktree(root)
                menu.close()
              }}
            />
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
 */
function Item({
  icon,
  name,
  hint,
  on,
  onClick,
}: {
  icon: GlyphName
  name: string
  hint: string
  on?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="at-spine__item"
      data-on={on || undefined}
      title={`${hint} · ${name}`}
      aria-label={name}
      aria-pressed={Boolean(on)}
      onClick={onClick}
    >
      <Glyph name={icon} size={15} />
    </button>
  )
}
