import { MarkdownView, TABLE, TD, TH, TR } from './markdown.tsx'
import { Rich } from './rich.tsx'

/**
 * A table figure: mono headings, cells in markdown, on hairline rules.
 */
export function TableView({
  columns,
  rows,
  caption,
}: {
  columns: readonly string[]
  rows: readonly (readonly string[])[]
  caption: string | null
}) {
  return (
    <figure className="m-0">
      <div className="overflow-x-auto">
        <table className={TABLE}>
          {/* Headings left blank mean a table with none: drawn, they would be an empty strip. */}
          {columns.some((c) => c.trim() !== '') && (
            <thead>
              <tr>
                {columns.map((c, i) => (
                  <th key={i} className={TH}>
                    <Rich text={c} />
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className={TR}>
                {row.map((cell, i) => (
                  <td key={i} className={TD}>
                    <MarkdownView text={cell} size="small" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption !== null && (
        <figcaption className="mt-1.5 text-muted">
          <MarkdownView text={caption} size="small" />
        </figcaption>
      )}
    </figure>
  )
}
