import { MarkdownView } from './markdown.tsx'

/**
 * A table, drawn the same whether it is a detail block or a figure: mono headings, cells
 * in markdown, on hairline rules. Its own module because both `evidence.tsx` and
 * `figure.tsx` draw it, and the first already imports the second.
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
        <table className="w-full border-collapse text-small">
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th
                  key={i}
                  className="border-b border-rule-strong px-2 py-1.5 text-left align-bottom font-mono text-label font-medium text-muted uppercase"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-b border-rule">
                {row.map((cell, i) => (
                  <td key={i} className="px-2 py-1.5 align-top">
                    <MarkdownView text={cell} size="small" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption !== null && (
        <figcaption className="mt-1.5 text-small text-muted">{caption}</figcaption>
      )}
    </figure>
  )
}
