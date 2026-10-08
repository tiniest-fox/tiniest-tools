/*
 * What the probe finds, as it crosses from the browser back to Node. The probe runs inside
 * the built page and Node reads its answer as `unknown`, so this file is both sides'
 * contract: the probe builds these, and `readFound` narrows what comes back.
 */

/** Each layout defect `audit` looks for, in the order it reports them. */
export const DEFECT_KINDS = [
  'hidden-label',
  'overlapping-labels',
  'cropped-step',
  'hidden-edge',
  'crossed-label',
  'stacked-arrowheads',
  'literal-markdown',
  'empty-header',
  'wrapped-code',
  'clipped-text',
  'sideways-scroll',
] as const

export type DefectKind = (typeof DEFECT_KINDS)[number]

/** What each kind means, as the report prints it. */
export const DEFECT_MEANING: Readonly<Record<DefectKind, string>> = {
  'hidden-label': 'a hop label drawn under a step box',
  'overlapping-labels': 'two hop labels drawn over each other, which read as one run of words',
  'cropped-step': 'a step box cut off at the side of a map that does not pan across',
  'hidden-edge': 'a hop drawn behind a step box',
  'crossed-label': 'a hop drawn through a fainter hop’s label',
  'stacked-arrowheads': 'two arrowheads drawn on the same spot',
  'literal-markdown': 'markdown shown as its punctuation',
  'empty-header': 'a table header row with nothing in it',
  'wrapped-code': 'a code line that wraps, so the wrap reads as a new line',
  'clipped-text': 'text cut off where nothing scrolls to it',
  'sideways-scroll': 'a page wider than a phone’s window, so it scrolls sideways',
}

/** One defect, where the probe found it on the page it was given. */
export interface Found {
  readonly kind: DefectKind
  /** The index of the `[data-figure]` it sits in, among the page's figures; null outside one. */
  readonly figure: number | null
  readonly detail: string
}

const isKind = (v: unknown): v is DefectKind => DEFECT_KINDS.some((k) => k === v)

/** The probe's answer, or an error: a probe that answers in another shape is a bug here. */
export function readFound(raw: unknown): Found[] {
  if (!Array.isArray(raw)) throw new Error('the audit probe did not answer with a list')
  return raw.map((item: unknown): Found => {
    if (typeof item !== 'object' || item === null) throw new Error('the audit probe misanswered')
    const kind: unknown = Reflect.get(item, 'kind')
    const figure: unknown = Reflect.get(item, 'figure')
    const detail: unknown = Reflect.get(item, 'detail')
    if (!isKind(kind) || typeof detail !== 'string') {
      throw new Error('the audit probe misanswered')
    }
    return { kind, figure: typeof figure === 'number' ? figure : null, detail }
  })
}
