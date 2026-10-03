import type { TakeFile, TakeView } from '../experiment/model.ts'
import { Prose } from './marks.tsx'

/*
 * How it works: each file of the take that `files.yaml` describes, in reading order, with its
 * note and the ranges it draws. A range is lines of the take's real code, read from the file
 * by the server, with the line numbers, the agent's line above it, and the gap between ranges
 * marked. No syntax colour yet.
 */

function FileView({ f }: { f: TakeFile }) {
  const spans = f.ranges.map((r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`))
  return (
    <div className="sr-snippet">
      <div className="sr-filehead">
        <span className="sr-mono">{f.path}</span>
        <span className="sr-muted">{spans.join(', ')}</span>
      </div>
      {f.note === null ? null : (
        <div className="sr-howprose">
          <Prose text={f.note} />
        </div>
      )}
      {f.ranges.map((r, i) => {
        const gap = i === 0 ? 0 : r.from - (f.ranges.at(i - 1)?.to ?? r.from - 1) - 1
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

export function HowTab({ take }: { take: TakeView }) {
  const described = take.files.filter((f) => f.note !== null || f.ranges.length > 0)
  if (described.length === 0) {
    return (
      <div className="sr-norecord" style={{ padding: '18px 20px', fontSize: 13 }}>
        This take’s files.yaml describes none of its files.
      </div>
    )
  }
  return (
    <div className="sr-pane">
      {described.map((f) => (
        <FileView key={f.path} f={f} />
      ))}
    </div>
  )
}
