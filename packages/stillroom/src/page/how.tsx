import type { How, HowPart } from '../experiment/model.ts'
import { Prose } from './marks.tsx'

/*
 * How it works: the agent's `how.md`, in the order it wrote it. Prose and plain code blocks
 * are its outline or pseudocode; a snippet is lines of the take's real code, read from the
 * file by the server, with the line numbers, the agent's line above each range, and the gap
 * between ranges marked. No syntax colour: walkdown's needs git hunks, and these are plain
 * files.
 */

type Snippet = Extract<HowPart, { kind: 'snippet' }>

function SnippetView({ s }: { s: Snippet }) {
  const spans = s.ranges.map((r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`))
  return (
    <div className="sr-snippet">
      <div className="sr-filehead">
        <span className="sr-mono">{s.file}</span>
        <span className="sr-muted">
          {spans.join(', ')}
          {s.total === null ? ' · could not be read' : ` of ${s.total} lines`}
        </span>
      </div>
      {s.ranges.map((r, i) => {
        const gap = i === 0 ? 0 : r.from - (s.ranges.at(i - 1)?.to ?? r.from - 1) - 1
        return (
          <div key={`${r.from}-${r.to}`}>
            {gap > 0 ? <div className="sr-gap">⋯ {gap} lines</div> : null}
            {r.says === null ? null : (
              <div className="sr-says">
                <Prose text={r.says} />
              </div>
            )}
            <pre className="sr-code">
              {r.lines.map((l, n) => (
                // A range's lines never reorder, so the place is a stable key.
                <div key={n}>
                  <span className="sr-ln">{r.from + n}</span>
                  {l}
                </div>
              ))}
            </pre>
          </div>
        )
      })}
    </div>
  )
}

export function HowTab({ how }: { how: How | null }) {
  if (how === null) {
    return (
      <div className="sr-norecord" style={{ padding: '18px 20px', fontSize: 13 }}>
        This take has no how.md, so nothing says how its code works.
      </div>
    )
  }
  return (
    <div className="sr-pane">
      <span className="sr-muted" style={{ fontSize: 12 }}>
        {how.form === 'snippet'
          ? 'Chosen lines of the take’s code, with the agent’s line on each'
          : 'The agent’s outline of the take’s code'}
      </span>
      {how.parts.map((p, i) =>
        p.kind === 'prose' ? (
          // Parts are drawn in the file's order and never reorder.
          <div key={i} className="sr-howprose">
            <Prose text={p.text} />
          </div>
        ) : (
          <SnippetView key={i} s={p} />
        ),
      )}
    </div>
  )
}
