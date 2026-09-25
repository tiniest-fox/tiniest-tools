import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  CornerDownRight,
  File,
  GitBranch,
  House,
  Info,
  Locate,
  Maximize2,
  Merge,
  Minimize2,
  TriangleAlert,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { NoteKind } from '../record/schema.ts'

/*
 * Every icon the page draws, from Lucide, picked in the drawer round; the flow's seven
 * came with the flow round. Each is drawn at
 * Lucide's own 2px stroke on its 24px grid, in `currentColor` so a utility class sets the
 * colour. One map by name, so the set is swapped here and nowhere else.
 */

export type IconName =
  | NoteKind
  | 'page'
  | 'chevron'
  | 'prev'
  | 'next'
  | 'close'
  | 'home'
  | 'hop'
  | 'join'
  | 'loop'
  | 'branch'
  | 'expand'
  | 'collapse'
  | 'locate'

const ICONS: Readonly<Record<IconName, LucideIcon>> = {
  decision: CircleCheck,
  drift: GitBranch,
  open: CircleDashed,
  warning: TriangleAlert,
  info: Info,
  page: File,
  chevron: ChevronRight,
  prev: ArrowLeft,
  next: ArrowRight,
  close: X,
  home: House,
  hop: ArrowDown,
  join: Merge,
  loop: Undo2,
  branch: CornerDownRight,
  expand: Maximize2,
  collapse: Minimize2,
  locate: Locate,
}

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  const Lucide = ICONS[name]
  return <Lucide size={size} aria-hidden="true" className="block shrink-0" />
}
