import { Icon } from '@tiniestfox/kit/ui/icons'
import type { Progress } from '../record/model.ts'

/*
 * What the page shows between `margin review` starting and the review being built, as the
 * loading round chose it (`.atelier/2026-10/pr-review-page/2026-10-22-final/loading.tsx`):
 * the page's shape, the rail greyed, and the steps named with the one under way spinning. A
 * step that fails says so in place, with what the terminal says.
 */

function Bars({ widths }: { widths: readonly number[] }) {
  return (
    <>
      {widths.map((w, i) => (
        <span key={i} className="mg-skel" style={{ width: `${w}%` }} />
      ))}
    </>
  )
}

export function Loading({ progress, error }: { progress: Progress | null; error: string | null }) {
  const pr = progress?.pr
  const failed = progress?.failed ?? error
  return (
    <div className="mg">
      <aside className="mg-rail" aria-hidden="true">
        <div className="mg-rail-pr">
          <div className="mg-rail-meta">{pr === undefined ? '' : `#${pr}`}</div>
          <div className="mg-skels">
            <Bars widths={[90, 60]} />
          </div>
        </div>
        <div className="mg-skel-groups">
          {[0, 1, 2].map((i) => (
            <div key={i} className="mg-skels">
              <Bars widths={[80 - i * 10, 40]} />
            </div>
          ))}
        </div>
        <div className="mg-rail-foot mg-skels">
          <Bars widths={[30]} />
          <span className="mg-skel" style={{ height: 84 }} />
          <span className="mg-skel" style={{ height: 36 }} />
        </div>
      </aside>
      <main className="mg-main">
        <div className="mg-steps" data-loading>
          <h2 className="mg-serif">Opening{pr === undefined ? '' : ` #${pr}`}</h2>
          <ol>
            {(progress?.steps ?? []).map((s) => (
              <li key={s.name} data-state={s.state}>
                <span className="mg-steps-mark">
                  {s.state === 'done' ? (
                    <Icon name="check" size={14} />
                  ) : s.state === 'now' ? (
                    <span className="mg-spin" />
                  ) : s.state === 'failed' ? (
                    <Icon name="close" size={14} />
                  ) : null}
                </span>
                <span>
                  {s.label}
                  {s.detail !== '' && <code>{s.detail}</code>}
                </span>
              </li>
            ))}
          </ol>
          {failed !== null && (
            <div className="mg-error" role="alert">
              <b>margin could not open this review.</b>
              <pre>{failed}</pre>
              <span className="mg-muted">
                The terminal says the same. Once it is fixed, run{' '}
                <code>margin review{pr === undefined ? '' : ` ${pr}`}</code> again.
              </span>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
