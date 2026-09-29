import type { ReactNode } from 'react'
import './header.css'
import { PrimaryRail, type PrimaryRailProps } from './PrimaryRail'
import type { Screen } from './Cell'

export type { Screen }

/**
 * The top region: the primary rail of cells, and under it whichever tab rails
 * the screen calls for.
 *
 * `rail` is a slot rather than something this decides — one rail, several, or
 * none. Which of them show follows the route — rounds on a grid, rounds and
 * then designs in focus — and that is `main.tsx`'s to know; pulling it in here
 * would double the prop list and tie the header to routing. As a slot, a design
 * round can render the real header with any rail it likes, which is most of why
 * this component exists.
 *
 * It is also one grid row where there used to be two. `.at-app` said
 * `auto auto minmax(0, 1fr)` and every caller had to know the rail was its
 * sibling; now the header owns its own stacking and the grid says `auto`.
 */
export function Header({ rail, ...cells }: PrimaryRailProps & { rail?: ReactNode }) {
  return (
    <div className="at-headers">
      <PrimaryRail {...cells} />
      {rail}
    </div>
  )
}
