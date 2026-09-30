import { Icon } from '@tiniestfox/kit/ui/icons'
import { MarkdownView } from './markdown.tsx'

/*
 * A `shift`: what this change moved, as two panels the author wrote in their own words,
 * settled in the shift round (`.atelier/2026-09/shift/2026-09-25-final/ground-and-raised.tsx`).
 * Before stays on the ground inside a hairline; After takes the sand tint and no edge, so
 * the two read apart without either being muted. There is no frame round the pair.
 *
 * Side by side from the `@xl` container width with the arrow in the gap, stacked below it
 * with the arrow turned down. A container query, as `before-after`, because the same
 * figure sits full width on a page and narrower beside an annotated snippet or in a column. Both cells stretch to the
 * taller one, and `basis-0` keeps them equal widths whatever each holds.
 *
 * The edge is an outline drawn inward rather than a border, so Before's text starts at
 * the same inset as After's.
 */

function Panel({ label, text, after }: { label: string; text: string; after: boolean }) {
  return (
    <div
      data-shift-panel={label.toLowerCase()}
      className={`flex min-w-0 flex-1 basis-0 flex-col gap-1.5 px-3.5 py-3 ${
        after ? 'bg-shift-tint' : 'bg-ground outline outline-1 -outline-offset-1 outline-rule'
      }`}
    >
      <span className="font-mono text-label text-muted uppercase">{label}</span>
      <MarkdownView text={text} size="body" />
    </div>
  )
}

export function ShiftView({ before, after }: { before: string; after: string }) {
  return (
    <div className="@container">
      <figure className="m-0 flex flex-col items-stretch gap-1 @xl:flex-row">
        <Panel label="Before" text={before} after={false} />
        <div className="flex shrink-0 items-center justify-center p-1 text-muted">
          <span className="hidden @xl:block">
            <Icon name="next" size={16} />
          </span>
          <span className="@xl:hidden">
            <Icon name="hop" size={16} />
          </span>
        </div>
        <Panel label="After" text={after} after={true} />
      </figure>
    </div>
  )
}
