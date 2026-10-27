// # The browser
//
// longhand's browser, Jump First as the shell study chose it
// (`.atelier/2026-10/longhand-shell/2026-10-23-final/kind-index.tsx`): no permanent tree, the
// jump box leading the top bar, the tree in a drawer, the mode switch at the right, and the
// Kind Index outline in a column left of the page. The page is the document view, drawn without
// its path line, since the jump box already names the file.

import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Model, Tree } from '../serve/wire.ts'
import { DiffView } from '../view/diff.tsx'
import { DocView } from '../view/document.tsx'
import { Bar } from './bar.tsx'
import { Drawer } from './drawer.tsx'
import { firstFile, listed, recentAfter, statusesOf, baseName } from './files.ts'
import { Jump } from './jump.tsx'
import { idsOf, outlineOf } from './outline.ts'
import { jumpTo, Rail, useCurrent } from './rail.tsx'
import {
  keyOf,
  type Mode,
  type Place,
  useKeys,
  useModel,
  usePlace,
  useRecent,
  useSaves,
  useTree,
} from './state.ts'

/** The open file, in the mode chosen, or what stopped it drawing. */
function Centre({ model, error }: { model: Model | null; error: string | null }) {
  if (error !== null) return <div className="jf-missing">{error}</div>
  if (model === null) return null
  return model.mode === 'working' ? (
    <DocView doc={model.doc} path={false} />
  ) : (
    <DiffView diff={model.diff} base={model.against} path={false} />
  )
}

/**
 * The open file as the page shows it: its model, or what stopped it drawing, and its outline
 * with the heading the page is scrolled to. A new file or mode starts at the top; a redraw
 * after a save keeps the place.
 */
function useShown(
  path: string | null,
  mode: Mode,
  reload: number,
  pane: RefObject<HTMLElement | null>,
  treeError: string | null,
) {
  const read = useModel(path, mode, reload)
  const key = keyOf(path, mode)
  const landed = read?.key === key
  const model = read?.model ?? null
  const error = treeError ?? (landed ? read.error : null)
  const shownKey = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!landed || shownKey.current === key) return
    shownKey.current = key
    pane.current?.scrollTo({ top: 0 })
  }, [landed, key, pane])
  const outline = useMemo(
    () =>
      model === null
        ? []
        : outlineOf(model.mode === 'working' ? { doc: model.doc } : { diff: model.diff }),
    [model],
  )
  const ids = useMemo(() => idsOf(outline), [outline])
  const heading = useCurrent(pane, ids, model)
  return { model: error === null ? model : null, error, outline, heading }
}

/** The checkout as the bar, the drawer and the jump box list it, in the mode chosen. */
function useListing(tree: Tree | null, diff: boolean) {
  const statuses = useMemo(() => statusesOf(tree?.changed ?? []), [tree])
  const changed = useMemo(() => (tree?.changed ?? []).map((c) => c.path), [tree])
  const files = useMemo(() => (tree === null ? [] : listed(tree, diff)), [tree, diff])
  return { statuses, changed, files, refName: tree?.base?.ref ?? 'main' }
}

/** Opens the first file when the address names none, and names the window for the open one. */
function useLanding(tree: Tree | null, place: Place): void {
  const { path, start } = place
  const first = tree === null ? null : firstFile(tree)
  useEffect(() => {
    if (path === null && first !== null) start(first)
  }, [first, path, start])
  useEffect(() => {
    document.title = [path === null ? null : baseName(path), tree?.name ?? null, 'longhand']
      .filter((s) => s !== null)
      .join(' · ')
  }, [path, tree])
}

/** The whole page: the bar, the outline, the open file, and the drawer and jump box over them. */
export function App() {
  const place = usePlace()
  const { path, mode } = place
  const [tick, setTick] = useState(0)
  const [reload, setReload] = useState(0)
  const again = (): void => setReload((r) => r + 1)
  const { tree, error: treeError } = useTree(tick, again)
  const [recent, setRecent] = useRecent(tree?.name ?? null)
  const [drawer, setDrawer] = useState(false)
  const [palette, setPalette] = useState(false)
  const toast = useSaves(path, () => setTick((t) => t + 1), again)
  useKeys(
    () => setPalette(true),
    () => {
      setPalette(false)
      setDrawer(false)
    },
  )

  useLanding(tree, place)

  const open = (p: string): void => {
    setRecent((r) => recentAfter(r, path, p))
    place.open(p)
    setPalette(false)
    setDrawer(false)
  }

  const pane = useRef<HTMLElement>(null)
  const { model, error, outline, heading } = useShown(path, mode, reload, pane, treeError)

  const diff = mode === 'diff'
  const { statuses, changed, files, refName } = useListing(tree, diff)

  return (
    <div className="jf">
      <Bar
        path={path}
        mode={mode}
        changed={tree !== null && tree.base === null ? null : changed.length}
        refName={refName}
        status={path === null ? null : (statuses.get(path) ?? null)}
        drawer={drawer}
        onDrawer={() => setDrawer(!drawer)}
        onJump={() => setPalette(true)}
        onMode={place.setMode}
      />
      <div className="jf-body">
        <aside className="jf-side" aria-label="Outline">
          <Rail
            groups={outline}
            diff={diff}
            current={heading}
            onJump={(id) => jumpTo(pane.current, id)}
          />
        </aside>
        <main className="jf-page" ref={pane}>
          <Centre model={model} error={error} />
        </main>
      </div>
      {toast === null ? null : (
        <div className="jf-toast" role="status">
          <span className="jf-toast-dot" /> Redrawn after a save · {toast}
        </div>
      )}
      {drawer ? (
        <>
          <div className="jf-scrim" onClick={() => setDrawer(false)} />
          <Drawer
            path={path}
            files={files}
            diff={diff}
            refName={refName}
            statuses={statuses}
            onOpen={open}
          />
        </>
      ) : null}
      {palette ? (
        <>
          <div className="jf-scrim" onClick={() => setPalette(false)} />
          <Jump
            path={path}
            diff={diff}
            refName={refName}
            files={files}
            recent={recent.filter((p) => p !== path && files.includes(p))}
            changed={changed}
            statuses={statuses}
            outline={outline}
            onOpen={open}
            onSection={(id) => {
              setPalette(false)
              jumpTo(pane.current, id)
            }}
          />
        </>
      ) : null}
    </div>
  )
}
