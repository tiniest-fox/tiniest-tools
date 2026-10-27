// # What the browser holds
//
// What the browser holds, each in its own hook: the checkout, read again on every save; the
// open file's model; where the person is, kept in the address; the recent files, kept in the
// browser's storage; and the toast a save raises.

import { useEffect, useRef, useState } from 'react'
import { messageOf } from '@tiniestfox/kit/errors'
import type { Model, Tree } from '../serve/wire.ts'
import { getModel, getTree, onSaved } from './api.ts'
import { baseName } from './files.ts'

// ## The checkout and the open file
//
// The checkout's files and the open file's model, each read from the server.

/** Whether the page shows a file as it is, or as its change against the base. */
export type Mode = Model['mode']

/** How long the toast that says a save was drawn stays up, in ms. */
const TOAST_MS = 2500

/** The checkout, read again each time `tick` moves; `onBaseMoved` is called when the base moved. */
export function useTree(
  tick: number,
  onBaseMoved: () => void,
): { tree: Tree | null; error: string | null } {
  const [state, setState] = useState<{ tree: Tree | null; error: string | null }>({
    tree: null,
    error: null,
  })
  const sha = useRef<string | null | undefined>(undefined)
  const moved = useRef(onBaseMoved)
  moved.current = onBaseMoved
  useEffect(() => {
    let live = true
    const load = async (): Promise<void> => {
      try {
        const tree = await getTree()
        if (!live) return
        setState({ tree, error: null })
        // A moved base changes every diff, the open file's among them.
        const now = tree.base?.sha ?? null
        if (sha.current !== undefined && sha.current !== now) moved.current()
        sha.current = now
      } catch (err) {
        if (live) setState((s) => ({ ...s, error: messageOf(err) }))
      }
    }
    void load()
    return () => {
      live = false
    }
  }, [tick])
  return state
}

/** One read of a file: the model, or the error that stopped it. */
export interface Read {
  /** `<mode>:<path>`, the file and mode it was read for. */
  readonly key: string
  readonly model: Model | null
  readonly error: string | null
}

/** The key a read is filed under, so a stale read is told from the one asked for. */
export const keyOf = (path: string | null, mode: Mode): string => `${mode}:${path ?? ''}`

/** A file's model, read again whenever `reload` moves. The last read stays until the next lands. */
export function useModel(path: string | null, mode: Mode, reload: number): Read | null {
  const [state, setState] = useState<Read | null>(null)
  useEffect(() => {
    if (path === null) return undefined
    let live = true
    const key = keyOf(path, mode)
    const load = async (): Promise<void> => {
      try {
        const model = await getModel(path, mode)
        if (live) setState({ key, model, error: null })
      } catch (err) {
        if (live) setState({ key, model: null, error: messageOf(err) })
      }
    }
    void load()
    return () => {
      live = false
    }
  }, [path, mode, reload])
  return state
}

// ## Where the person is
//
// The open file and the mode, kept in the address.

/** The open file and the mode the address names; the working tree when it names none. */
function fromAddress(): { path: string | null; mode: Mode } {
  const q = new URLSearchParams(window.location.search)
  return { path: q.get('file'), mode: q.get('mode') === 'diff' ? 'diff' : 'working' }
}

/** Writes the open file and the mode into the address, as a new step only when `push` is set. */
function toAddress(path: string | null, mode: Mode, push: boolean): void {
  const q = new URLSearchParams()
  if (path !== null) q.set('file', path)
  if (mode === 'diff') q.set('mode', 'diff')
  const url = `${window.location.pathname}?${q.toString()}`
  if (push) window.history.pushState(null, '', url)
  else window.history.replaceState(null, '', url)
}

/** Where the person is, and the ways to move. */
export interface Place {
  readonly path: string | null
  readonly mode: Mode
  /** Opens a file, as a step the browser's back button returns from. */
  readonly open: (path: string) => void
  /** Opens a file in place of none, without a step to return to. */
  readonly start: (path: string | null) => void
  readonly setMode: (mode: Mode) => void
}

/** The open file and the mode, in the address, so a reload or a link lands where it was. */
export function usePlace(): Place {
  const [place, setPlace] = useState(fromAddress)
  useEffect(() => {
    const on = (): void => setPlace(fromAddress())
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  return {
    ...place,
    open: (path) => {
      if (path !== place.path) toAddress(path, place.mode, true)
      setPlace({ ...place, path })
    },
    start: (path) => {
      toAddress(path, place.mode, false)
      setPlace({ ...place, path })
    },
    setMode: (mode) => {
      toAddress(place.path, mode, false)
      setPlace({ ...place, mode })
    },
  }
}

// ## The recent files and the saves
//
// The recent files, kept in the browser's storage, and what a save and a key press do.

/** The storage key that holds one checkout's recent files. */
const recentKey = (name: string): string => `longhand:recent:${name}`

/** The recent files kept for a checkout; none when storage holds nothing readable. */
function readRecent(name: string): string[] {
  try {
    const held: unknown = JSON.parse(window.localStorage.getItem(recentKey(name)) ?? '[]')
    return Array.isArray(held) ? held.filter((p) => typeof p === 'string') : []
  } catch {
    return []
  }
}

/** The recent files of the checkout called `name`, kept in the browser so a reload keeps them. */
export function useRecent(
  name: string | null,
): [readonly string[], (f: (r: readonly string[]) => readonly string[]) => void] {
  const [recent, setRecent] = useState<readonly string[]>([])
  useEffect(() => {
    if (name !== null) setRecent(readRecent(name))
  }, [name])
  useEffect(() => {
    if (name !== null) window.localStorage.setItem(recentKey(name), JSON.stringify(recent))
  }, [name, recent])
  return [recent, setRecent]
}

/**
 * Listens for saves: every one reads the tree again, and one that touched the open file, or
 * named no file, reads it again and raises the toast. Returns the toast's file name, or null.
 */
export function useSaves(
  path: string | null,
  onTree: () => void,
  onFile: () => void,
): string | null {
  const [toast, setToast] = useState<string | null>(null)
  const now = useRef({ path, onTree, onFile })
  now.current = { path, onTree, onFile }
  useEffect(() => {
    const loaded = Date.now()
    let timer: number | undefined
    const stop = onSaved((saved) => {
      // The stream's last event, sent as it connects, is older than this page.
      if (saved.at < loaded) return
      const { path: open, onTree: tree, onFile: file } = now.current
      tree()
      if (open === null || (saved.paths.length > 0 && !saved.paths.includes(open))) return
      file()
      setToast(baseName(open))
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setToast(null), TOAST_MS)
    })
    return () => {
      stop()
      window.clearTimeout(timer)
    }
  }, [])
  return toast
}

/** ⌘P or Ctrl-P opens the jump box, in place of the browser's print; Esc closes what is open. */
export function useKeys(onJump: () => void, onEscape: () => void): void {
  const now = useRef({ onJump, onEscape })
  now.current = { onJump, onEscape }
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        now.current.onJump()
      }
      if (e.key === 'Escape') now.current.onEscape()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
}
