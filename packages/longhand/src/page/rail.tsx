// # The outline rail
//
// The outline left of the page, Kind Index as the shell study chose it: regions as serif
// headings with their intro's first sentence, or kinds as small labels with counts; under
// them each entry's glyph, its name in mono and its doc's first sentence. Clicking scrolls the
// page to the entry, and the heading nearest the page's top is drawn in the accent.

import { useEffect, useState, type RefObject } from 'react'
import { GLYPHS, type Group } from './outline.ts'

/** Scrolls a pane so a heading sits near its top. */
export function jumpTo(pane: HTMLElement | null, id: string): void {
  const h = pane?.querySelector(`[id="${CSS.escape(id)}"]`)
  if (pane === null || h === null || h === undefined) return
  const top = pane.scrollTop + h.getBoundingClientRect().top - pane.getBoundingClientRect().top
  pane.scrollTo({ top: top - 20, behavior: 'smooth' })
}

/**
 * The id of the heading nearest above the top of a scrolling pane, or null above the first:
 * there the reader is in the file's opening. `key` changes when the page under the pane does.
 */
export function useCurrent(
  pane: RefObject<HTMLElement | null>,
  ids: readonly string[],
  key: unknown,
): string | null {
  const [at, setAt] = useState<string | null>(null)
  const joined = ids.join('\n')
  useEffect(() => {
    const el = pane.current
    if (el === null) return undefined
    const list = joined === '' ? [] : joined.split('\n')
    const on = (): void => {
      const top = el.getBoundingClientRect().top + 24
      let cur: string | null = null
      for (const id of list) {
        const h = el.querySelector(`[id="${CSS.escape(id)}"]`)
        if (h !== null && h.getBoundingClientRect().top <= top) cur = id
      }
      setAt(cur)
    }
    on()
    el.addEventListener('scroll', on, { passive: true })
    return () => el.removeEventListener('scroll', on)
  }, [pane, joined, key])
  return at
}

/** The outline, its entries buttons that scroll the page; one with no heading is disabled. */
export function Rail({
  groups,
  diff,
  current,
  onJump,
}: {
  groups: readonly Group[]
  diff: boolean
  current: string | null
  onJump: (id: string) => void
}) {
  if (groups.length === 0)
    return <div className="ki-empty">{diff ? 'Nothing changed here.' : 'No sections.'}</div>
  return (
    <div className="ki">
      {groups.map((g, gi) => (
        <section key={g.id ?? `${gi}:${g.title}`} className="ki-group">
          {g.title === '' ? null : (
            <button
              type="button"
              className="ki-head"
              data-region={g.region ? '' : undefined}
              data-on={g.id !== null && g.id === current ? '' : undefined}
              disabled={g.id === null}
              onClick={() => g.id !== null && onJump(g.id)}
            >
              {g.title}
              {g.region ? null : <span className="ki-n">{g.entries.length}</span>}
            </button>
          )}
          {g.intro === '' ? null : <div className="ki-intro">{g.intro}</div>}
          {g.entries.map((e, ei) => (
            <button
              type="button"
              key={e.id ?? `${ei}:${e.name}`}
              className="ki-item"
              data-on={e.id !== null && e.id === current ? '' : undefined}
              disabled={e.id === null}
              onClick={() => e.id !== null && onJump(e.id)}
            >
              <span className="ki-glyph" data-k={e.kind} data-st={e.status ?? undefined}>
                {GLYPHS[e.kind] ?? '·'}
              </span>
              <span className="ki-name">{e.name}</span>
              {e.gloss !== null ? (
                <span className="ki-gloss">{e.gloss}</span>
              ) : e.id !== null && e.kind !== 'heading' ? (
                <span className="ki-gloss" data-none="">
                  no doc
                </span>
              ) : null}
            </button>
          ))}
        </section>
      ))}
    </div>
  )
}
