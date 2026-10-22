import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { Fragment, useEffect, useState } from 'react'
import type { FileDir } from '../file-tree.ts'
import { Icon } from './icons.tsx'

/*
 * A tree of files whose rows open in place, as walkdown's guide settled it
 * (`.atelier/2026-10/change-guide-*`, the last picks in `change-guide-whole-file` and
 * `change-guide-claims`): a directory is a row, never a control; a file's row is a chevron,
 * what the diff did to it, its name and its reason, with the lines it gained and lost at the
 * right. A row that opens becomes the head of a hairline frame that grows under it, and a
 * click on that row closes it again.
 *
 * Moved here from walkdown unchanged but for its styling, so a second tool's tree reads and
 * opens the same way. What a frame holds is the tool's. Styled by `controls.css`.
 */

/**
 * Data attributes a tool hangs on what is drawn here, its tests' and audits' handles, by
 * name without the `data-` prefix.
 */
export type DataAttrs = Readonly<Record<string, string | boolean | undefined>>

const dataProps = (d: DataAttrs | undefined): Record<string, string | boolean | undefined> =>
  Object.fromEntries(Object.entries(d ?? {}).map(([k, v]) => [`data-${k}`, v]))

/**
 * What opens under a row, growing from nothing to its height and back, so it reads as the
 * row's own. It stays mounted until it has closed, or there would be nothing to shrink.
 */
export function Grow({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open)
  const [tall, setTall] = useState(false)
  useEffect(() => {
    if (open) {
      setMounted(true)
      // Two frames: one to lay it out at no height, one to start the transition from there.
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setTall(true)))
      return () => cancelAnimationFrame(id)
    }
    setTall(false)
    const id = setTimeout(() => setMounted(false), 220)
    return () => clearTimeout(id)
  }, [open])
  if (!mounted) return null
  return (
    <div className="tf-grow" data-tall={tall ? '' : undefined}>
      <div className="tf-grow-inner">{children}</div>
    </div>
  )
}

/**
 * The chevron that leads a row which opens in place: right at rest, down while open. It
 * turns to ink while the pointer is over whatever carries `data-turns`, the whole row.
 */
export function Turn({ open, size = 12 }: { open: boolean; size?: number }) {
  return (
    <span className="tf-turn" data-open={open ? '' : undefined}>
      <Icon name="chevron" size={size} />
    </span>
  )
}

/** At the right of an open row: the same click closes it, and this says so. */
export function Close({ open }: { open: boolean }) {
  return (
    <span data-collapse className="tf-frame-close" data-open={open ? '' : undefined}>
      <Icon name="close" size={12} />
    </span>
  )
}

/** The frame a row grows when it opens: a hairline box whose head is the row itself. */
export function Frame({
  open,
  data,
  children,
}: {
  open: boolean
  data?: DataAttrs | undefined
  children: ReactNode
}) {
  return (
    <div {...dataProps(data)} data-open={open} className="tf-frame">
      {children}
    </div>
  )
}

/**
 * A frame's head, the row that opens and closes it. It is a button, unless the row holds a
 * control of its own, a link in a tag, when it is a div that acts as one, since a button may
 * not hold another. `wide` spaces its parts further apart at desk width, as a file's row is.
 */
export function FrameHead({
  open,
  onToggle,
  nested = false,
  wide = false,
  data,
  children,
}: {
  open: boolean
  onToggle: () => void
  nested?: boolean
  wide?: boolean
  data?: DataAttrs | undefined
  children: ReactNode
}) {
  const common = {
    ...dataProps(data),
    'aria-expanded': open,
    'data-turns': '',
    'data-wide': wide ? '' : undefined,
    className: 'tf-frame-head',
    onClick: onToggle,
  }
  if (!nested) {
    return (
      <button type="button" {...common}>
        {children}
      </button>
    )
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    onToggle()
  }
  return (
    <div role="button" tabIndex={0} onKeyDown={onKeyDown} {...common}>
      {children}
    </div>
  )
}

/** What a diff did to a file. */
export type FileStatus = 'added' | 'modified' | 'deleted'

const GLYPH: Readonly<Record<FileStatus, string>> = { added: '+', modified: '•', deleted: '−' }

/**
 * What the diff did to a file, before its name: by colour and by shape, so neither carries
 * it alone. `title` is the tool's word for it.
 */
export function StatusMark({ status, title }: { status: FileStatus; title: string }) {
  return (
    <span data-status={status} title={title} className="tf-status">
      {GLYPH[status]}
    </span>
  )
}

/** `+12 −3`, in the diff's colours; a side with nothing is left out. */
export function Counts({
  counts,
}: {
  counts: { readonly added: number; readonly removed: number }
}) {
  return (
    <span className="tf-counts">
      {counts.added > 0 && <span className="tf-counts-add">+{counts.added}</span>}
      {counts.added > 0 && counts.removed > 0 && ' '}
      {counts.removed > 0 && <span className="tf-counts-del">−{counts.removed}</span>}
    </span>
  )
}

/**
 * A file's row and the frame it opens: a chevron, what the diff did to it, its name, and its
 * reason under it, with the lines it gained and lost at the right, or under the name in a
 * narrow window. A file nothing changed, a snapshot's, has no status and no counts. What the
 * frame holds, `children`, is the tool's.
 */
export function FileRow({
  open,
  onToggle,
  name,
  status,
  about,
  counts,
  tags,
  trail,
  data,
  headData,
  children,
}: {
  open: boolean
  onToggle: () => void
  name: string
  status: { readonly status: FileStatus; readonly title: string } | null
  about: ReactNode
  counts: { readonly added: number; readonly removed: number } | null
  /** After the name, on its line: where else the file is, say. */
  tags?: ReactNode
  /** At the right, before the counts: what the tool tallies on the file. */
  trail?: ReactNode
  data?: DataAttrs | undefined
  headData?: DataAttrs | undefined
  children: ReactNode
}) {
  return (
    <Frame open={open} data={data}>
      <FrameHead open={open} onToggle={onToggle} wide data={headData}>
        <span className="tf-file-turn">
          <Turn open={open} size={14} />
        </span>
        <span className="tf-file-main">
          <span className="tf-file-line">
            {status !== null && <StatusMark status={status.status} title={status.title} />}
            <span className="tf-file-name">{name}</span>
            {tags}
            {counts !== null && (
              <span className="tf-file-counts" data-narrow>
                <Counts counts={counts} />
              </span>
            )}
          </span>
          <span className="tf-file-about">{about}</span>
        </span>
        {trail !== undefined && <span className="tf-file-trail">{trail}</span>}
        {counts !== null && (
          <span className="tf-file-counts" data-desk>
            <Counts counts={counts} />
          </span>
        )}
        <Close open={open} />
      </FrameHead>
      <Grow open={open}>{children}</Grow>
    </Frame>
  )
}

// A custom property, which React's CSSProperties has no key for; widened, not cast.
const depthStyle = (depth: number): CSSProperties & Record<`--${string}`, string> => ({
  '--tf-tree-depth': String(depth),
})

/**
 * Files as a tree: a directory is a row, never a control, and what it holds hangs off a
 * hairline under it. Each file is drawn by `file`, a `FileRow` as a rule. Each nest sets
 * `--tf-tree-depth`, how many it is inside, so a tool can take an open frame back out of the
 * indent to the tree's full width.
 */
export function FileTree<F>({
  dir,
  file,
  depth = 0,
}: {
  dir: FileDir<F>
  file: (f: F, name: string) => ReactNode
  depth?: number
}) {
  return (
    <>
      {dir.dirs.map((d) => (
        <div key={d.name} data-dir={d.name}>
          <div className="tf-tree-dir">
            <Icon name="folder" size={12} />
            {d.name}/
          </div>
          <div className="tf-tree-nest" style={depthStyle(depth + 1)}>
            <FileTree dir={d} file={file} depth={depth + 1} />
          </div>
        </div>
      ))}
      {dir.files.map((f) => (
        <Fragment key={f.name}>{file(f.file, f.name)}</Fragment>
      ))}
    </>
  )
}
