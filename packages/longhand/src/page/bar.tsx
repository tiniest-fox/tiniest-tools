// # The top bar
//
// The top bar, left to right: the `Files` button that opens the drawer, the wordmark, the jump
// box centred showing the open file's path, and the mode switch. The path's folders are muted
// and cut from the left, so the folders nearest the file stay; the file's name is in ink.

import { Icon } from '@tiniestfox/kit/ui/icons'
import { baseName, dirName, type Status } from './files.ts'
import type { Mode } from './state.ts'

/** What the bar shows, and what each of its controls asks the page to do. */
export interface BarProps {
  readonly path: string | null
  readonly mode: Mode
  /** Null when there is no base, and so no diff mode. */
  readonly changed: number | null
  readonly refName: string
  /** The open file's change, for the dot on `Diff`. */
  readonly status: Status | null
  readonly drawer: boolean
  readonly onDrawer: () => void
  readonly onJump: () => void
  readonly onMode: (mode: Mode) => void
}

/** The top bar, its jump box naming the open file. */
export function Bar(props: BarProps) {
  const { path, mode, changed, refName, status, drawer, onDrawer, onJump, onMode } = props
  const dir = path === null ? '' : dirName(path)
  return (
    <header className="jf-bar">
      <button type="button" className="jf-files" onClick={onDrawer} aria-pressed={drawer}>
        <Icon name="menu" />
        Files
      </button>
      <div className="jf-brand">longhand</div>
      <button type="button" className="jf-box" onClick={onJump} title={path ?? undefined}>
        {dir === '' ? null : (
          <span className="jf-box-dir">
            <bdi>{dir}/</bdi>
          </span>
        )}
        <span className="jf-box-name">{path === null ? 'Find a file' : baseName(path)}</span>
        <kbd>⌘P</kbd>
      </button>
      <div className="jf-modes" role="group" aria-label="Mode">
        <button type="button" aria-pressed={mode === 'working'} onClick={() => onMode('working')}>
          Working tree
        </button>
        <button
          type="button"
          aria-pressed={mode === 'diff'}
          disabled={changed === null}
          title={changed === null ? `HEAD shares no history with ${refName}` : undefined}
          onClick={() => onMode('diff')}
        >
          Diff <span className="jf-count">{changed ?? 0}</span>
          {status === null ? null : <span className="jf-dot" data-st={status} />}
        </button>
      </div>
    </header>
  )
}
