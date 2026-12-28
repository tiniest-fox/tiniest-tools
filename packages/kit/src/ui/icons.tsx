import {
  AppWindow,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Blocks,
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Copy,
  CornerDownRight,
  Ellipsis,
  File,
  FileCode,
  FileText,
  Folder,
  GitBranch,
  GitPullRequest,
  GripVertical,
  House,
  Laptop,
  List,
  Locate,
  MapPin,
  Menu,
  Maximize2,
  Merge,
  Minimize2,
  Monitor,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  PictureInPicture2,
  Ruler,
  Scale,
  Scan,
  SlidersHorizontal,
  Smartphone,
  Tablet,
  TriangleAlert,
  Undo2,
  Unplug,
  X,
  ZoomIn,
  type LucideIcon,
} from 'lucide-react'
import type { HueName } from './theme.ts'

/*
 * Every icon either tool draws, from Lucide, by name — one map, so the set is swapped here
 * and nowhere else, and a glyph one tool has is there for the other to reach for. Each is
 * drawn at Lucide's own 2px stroke on its 24px grid, the same in every tool, and in
 * `currentColor` so the rule around it sets the colour.
 *
 * Names say what the icon means where it is used, not what it depicts, which is why two
 * names can share a glyph (`risk` and `warn`, `page` and `file`). They come from the two
 * tools' own sets as they were; the one clash, `branch`, stays walkdown's step in a flow,
 * and atelier's checkout switcher is `worktree`. A glyph is hand-drawn only where Lucide has
 * nothing that fits, and then it belongs to the tool that needs it, not to this map.
 */

export type IconName =
  // The supporting hues, as walkdown's claim kinds draw them.
  | HueName
  | 'plain'
  // walkdown's page: navigation, the flow, a figure's controls.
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
  // walkdown's links: a reference to a plain claim, a pull request, code, anywhere else.
  | 'claim'
  | 'pull'
  | 'code'
  | 'outside'
  // atelier's chrome: the header's cells, the options inside them, the tweaks card.
  | 'dropdown'
  | 'frame'
  | 'zoom'
  | 'sliders'
  | 'grip'
  | 'dock'
  | 'float'
  | 'phone'
  | 'tablet'
  | 'laptop'
  | 'full'
  | 'fit'
  | 'copy'
  | 'check'
  | 'worktree'
  | 'warn'
  | 'pin'
  | 'blocks'
  | 'file'
  | 'archive'
  // atelier's phone header: the menu holding what the desk header lays out as cells.
  | 'more'
  // walkdown's guide: a directory row of a concept's tree.
  | 'folder'
  // stillroom's bench: the Details sidebar folding to its rail, and opening from it.
  | 'fold'
  | 'unfold'
  // longhand's top bar: the button that opens the file tree's drawer.
  | 'menu'

export const ICONS: Readonly<Record<IconName, LucideIcon>> = {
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
  home: House,
  close: X,
  claim: FileText,
  pull: GitPullRequest,
  code: FileCode,
  outside: ArrowUpRight,
  dropdown: ChevronDown,
  frame: Monitor,
  zoom: ZoomIn,
  sliders: SlidersHorizontal,
  grip: GripVertical,
  // The tweaks card against an edge, and the same card standing off it.
  dock: PanelRight,
  float: PictureInPicture2,
  phone: Smartphone,
  tablet: Tablet,
  laptop: Laptop,
  full: AppWindow,
  fit: Scan,
  copy: Copy,
  check: Check,
  worktree: GitBranch,
  warn: TriangleAlert,
  pin: MapPin,
  blocks: Blocks,
  file: File,
  archive: Archive,
  more: Ellipsis,
  folder: Folder,
  // The panel drawn with its chevron, so the glyph says which way the sidebar will go.
  fold: PanelRightClose,
  unfold: PanelRightOpen,
  menu: Menu,
}

/** One icon, decorative: whatever it stands for is said by the words beside it. */
export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  const Lucide = ICONS[name]
  return <Lucide size={size} aria-hidden="true" focusable="false" className="tf-icon" />
}
