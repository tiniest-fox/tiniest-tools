import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Braces,
  ChevronRight,
  CircleDashed,
  CornerDownRight,
  File,
  House,
  List,
  Locate,
  Maximize2,
  Merge,
  Minimize2,
  Ruler,
  Scale,
  TriangleAlert,
  Undo2,
  Unplug,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { EvidenceKind } from '../view/model.ts'

/*
 * Every icon the page draws, from Lucide, picked in the drawer round; the flow's seven
 * came with the flow round, and the claim kinds' with the typed-claims round. Each is drawn at
 * Lucide's own 2px stroke on its 24px grid, in `currentColor` so a utility class sets the
 * colour. One map by name, so the set is swapped here and nowhere else.
 */

export type IconName =
  | EvidenceKind
  | 'page'
  | 'chevron'
  | 'prev'
  | 'next'
  | 'hop'
  | 'join'
  | 'loop'
  | 'branch'
  | 'expand'
  | 'collapse'
  | 'locate'
  | 'payload'
  | 'home'
  | 'close'

const ICONS: Readonly<Record<IconName, LucideIcon>> = {
  tradeoff: Scale,
  open: CircleDashed,
  risk: TriangleAlert,
  breaking: Unplug,
  measured: Ruler,
  plain: List,
  page: File,
  chevron: ChevronRight,
  prev: ArrowLeft,
  next: ArrowRight,
  hop: ArrowDown,
  join: Merge,
  loop: Undo2,
  branch: CornerDownRight,
  expand: Maximize2,
  collapse: Minimize2,
  locate: Locate,
  // An icon, not `{ }` in text: two glyphs and a space can wrap apart in a narrow box.
  payload: Braces,
  // The files page's root: the repository the tree hangs from.
  home: House,
  // A gallery's full-screen view.
  close: X,
}

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  const Lucide = ICONS[name]
  return <Lucide size={size} aria-hidden="true" className="block shrink-0" />
}
