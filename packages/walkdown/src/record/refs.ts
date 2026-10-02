import type { Claim, Payload, Walkdown, WalkTable } from './schema.ts'
import type { Segment } from './source.ts'

/*
 * A reference: a markdown link whose target is `#` and a claim's id,
 * `[the size guard](#guard.size)`. Any markdown in a record may name any claim in it, and
 * on the page a click opens that claim. A plain link, so a record still reads in any
 * markdown viewer, and `#` because a built page has no anchors of its own for one to mean.
 *
 * Found by scanning rather than parsing, because `check` runs where the runtime has only
 * `yaml` and `zod`. Code is blanked out first, fences and spans alike, so a link quoted
 * as code is not one. The page does parse: react-markdown hands it each link's target,
 * and `claimOf` reads both the same way.
 */

export interface Ref {
  /** The link's words, as written. */
  readonly words: string
  /** The claim it names. */
  readonly id: string
  /** Where it starts in the text, and the line it is on, 0 for the first. */
  readonly index: number
  readonly line: number
  /** How long the whole link is, `[`, words, target and `)`. */
  readonly length: number
}

/** The claim a link's target names, or null for a target that is not a reference. */
export function claimOf(href: string): string | null {
  if (!href.startsWith('#') || href.length === 1) return null
  try {
    return decodeURIComponent(href.slice(1))
  } catch {
    return href.slice(1)
  }
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/
/** An inline code span, its backticks and all. */
export const CODE_SPAN = /(?<!`)(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g
const LINK = /\[([^\]\n]*)\]\((#[^)\s]*)\)/g

// Blanked to spaces, not removed, so every offset still points into the text as written.
export const blank = (s: string): string => s.replaceAll(/[^\n]/g, ' ')

const withoutCode = (text: string): string => withoutFences(text).replaceAll(CODE_SPAN, blank)

/** Markdown with every fenced block's lines blanked, its code spans left as written. */
export function withoutFences(text: string): string {
  let open: string | null = null
  const lines = text.split('\n').map((line) => {
    const marker = FENCE.exec(line)?.[1]
    if (open === null) {
      if (marker === undefined) return line
      open = marker
      return blank(line)
    }
    if (marker !== undefined && marker[0] === open[0] && marker.length >= open.length) {
      open = null
    }
    return blank(line)
  })
  return lines.join('\n')
}

/** Every reference in a piece of markdown, in order. */
export function refsIn(text: string): Ref[] {
  const out: Ref[] = []
  for (const m of withoutCode(text).matchAll(LINK)) {
    const id = claimOf(m[2] ?? '')
    if (id === null) continue
    const words = text.slice(m.index + 1, m.index + 1 + (m[1] ?? '').length)
    const line = text.slice(0, m.index).split('\n').length - 1
    out.push({ words, id, index: m.index, line, length: m[0].length })
  }
  return out
}

/** Every reference rewritten by `to`, the rest of the text as written. */
export function replaceRefs(text: string, to: (ref: Ref) => string): string {
  let out = ''
  let at = 0
  for (const ref of refsIn(text)) {
    out += text.slice(at, ref.index) + to(ref)
    at = ref.index + ref.length
  }
  return out + text.slice(at)
}

/**
 * Every piece of markdown a claim holds, with the path to it: its line, its prose, and
 * each figure field drawn as markdown. A title is left out, since it draws code only.
 */
export function markdownOf(claim: Claim): { fields: Segment[]; text: string }[] {
  const out: { fields: Segment[]; text: string }[] =
    claim.line === undefined ? [] : [{ fields: ['line'], text: claim.line }]
  for (const [i, block] of (claim.body ?? []).entries()) {
    const at = (...rest: Segment[]) => ['body', i, ...rest]
    if (typeof block === 'string') {
      out.push({ fields: at(), text: block })
    } else if (
      block.type === 'excerpt' ||
      block.type === 'before-after' ||
      block.type === 'cases'
    ) {
      if (block.how !== undefined) out.push({ fields: at('how'), text: block.how })
    } else if (block.type === 'shift') {
      out.push({ fields: at('before'), text: block.before })
      out.push({ fields: at('after'), text: block.after })
    } else if (block.type === 'table') {
      // A data file's cells are drawn as written, never as markdown.
      for (const [r, row] of (block.rows ?? []).entries()) {
        row.forEach((cell, c) => out.push({ fields: at('rows', r, c), text: cell }))
      }
      if (block.caption !== undefined) out.push({ fields: at('caption'), text: block.caption })
    } else if (block.type === 'compare') {
      // A verdict and a name draw backtick code alone, as a title does.
      block.aspects.forEach((aspect, a) =>
        aspect.cells.forEach((cell, c) => {
          if (cell.explanation !== undefined)
            out.push({
              fields: at('aspects', a, 'cells', c, 'explanation'),
              text: cell.explanation,
            })
        }),
      )
      block.shared?.forEach((s, k) =>
        out.push({ fields: at('shared', k, 'explanation'), text: s.explanation }),
      )
      block.options.forEach((option, o) => {
        if (option.because !== undefined)
          out.push({ fields: at('options', o, 'because'), text: option.because })
      })
      if (block.cost !== undefined) out.push({ fields: at('cost'), text: block.cost })
    } else if (block.type === 'walkthrough') {
      block.hops.forEach((hop, h) => {
        if (hop.means !== undefined) out.push({ fields: at('hops', h, 'means'), text: hop.means })
      })
    } else if (block.type === 'flow') {
      block.lenses?.forEach((lens, l) => {
        for (const [step, note] of Object.entries(lens.again ?? {}))
          out.push({ fields: at('lenses', l, 'again', step), text: note })
      })
    } else if (block.type === 'image') {
      if (block.caption !== undefined) out.push({ fields: at('caption'), text: block.caption })
    } else if (block.type === 'gallery') {
      block.groups.forEach((group, g) => {
        if (group.caption !== undefined)
          out.push({ fields: at('groups', g, 'caption'), text: group.caption })
        group.shots.forEach((shot, s) => {
          if (shot.caption !== undefined)
            out.push({ fields: at('groups', g, 'shots', s, 'caption'), text: shot.caption })
        })
      })
    }
  }
  return out
}

/**
 * Every piece of text in a payload file that may hold a reference, with the path to it:
 * the input's value, each stage's `does` and `value`, and the outcome.
 */
export function markdownOfPayload(payload: Payload): { fields: Segment[]; text: string }[] {
  const out: { fields: Segment[]; text: string }[] = []
  if (payload.input?.value !== undefined) {
    out.push({ fields: ['input', 'value'], text: payload.input.value })
  }
  for (const [k, stage] of payload.stages.entries()) {
    if (stage.does !== undefined) out.push({ fields: ['stages', k, 'does'], text: stage.does })
    if (stage.value !== undefined) out.push({ fields: ['stages', k, 'value'], text: stage.value })
  }
  if (payload.outcome !== undefined) out.push({ fields: ['outcome'], text: payload.outcome })
  return out
}

/** The markdown a walkthrough's table file holds: each example's outcome. */
export function markdownOfTable(table: WalkTable): { fields: Segment[]; text: string }[] {
  return Object.entries(table.examples ?? {}).flatMap(([outcome, ex]) =>
    ex.outcome === undefined
      ? []
      : [{ fields: ['examples', outcome, 'outcome'], text: ex.outcome }],
  )
}

/** The markdown the top page's header draws: the motivation and the change before and after. */
export function markdownOfHeader(record: Walkdown): { fields: Segment[]; text: string }[] {
  return (['motivation', 'before', 'after'] as const).flatMap((field) => {
    const text = record[field]
    return text === undefined ? [] : [{ fields: [field], text }]
  })
}
