import type { ReactNode } from 'react'
import { spansOf, type Runs, type SyntaxHue } from '@tiniestfox/kit/ui/syntax'

/*
 * A line drawn in its syntax runs, for every place the page draws coloured text: a hunk, a
 * quoted text, a sketch and a fence in markdown. Its own module because markdown draws
 * fences and the code blocks draw markdown, so neither can import the other.
 */

const HUE: Readonly<Record<SyntaxHue, string>> = {
  keyword: 'text-syntax-keyword',
  string: 'text-syntax-string',
  constant: 'text-syntax-constant',
  tag: 'text-syntax-tag',
  name: 'text-syntax-name',
  call: 'text-syntax-call',
  comment: 'text-syntax-comment italic',
  rule: 'text-syntax-rule font-medium',
  hole: 'text-syntax-hole',
}

/**
 * A line's text in its syntax runs, less the `cut` of indent every line of the block
 * loses. Runs are over the line as written, so the cut is taken off the front of them.
 */
export function coloured(text: string, runs: Runs | undefined, cut: number): ReactNode {
  if (runs === undefined || runs.length === 0) return text.slice(cut)
  return spansOf(text, runs, cut).map((s, i) =>
    s.hue === null ? (
      s.text
    ) : (
      <span key={i} className={HUE[s.hue]}>
        {s.text}
      </span>
    ),
  )
}
