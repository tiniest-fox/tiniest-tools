import { parse, YAMLParseError } from 'yaml'

/*
 * YAML as every file of the format is read: the value, or where it stopped parsing and why.
 * The parser's own message ends in its location and a code frame on the lines after it; only
 * its first line is kept, with the location as numbers, so `yamlProblem` writes every place
 * the one way.
 */

export type ParsedYaml =
  | { readonly ok: true; readonly value: unknown }
  | {
      readonly ok: false
      /** From 1, in the text parsed; `null` when the parser named no place. */
      readonly line: number | null
      readonly col: number | null
      readonly message: string
    }

export function parseYaml(text: string): ParsedYaml {
  try {
    return { ok: true, value: parse(text) }
  } catch (err) {
    if (!(err instanceof Error)) return { ok: false, line: null, col: null, message: 'unreadable' }
    const first = err.message.split('\n')[0] ?? ''
    const pos = err instanceof YAMLParseError ? err.linePos?.[0] : undefined
    const message = first.replace(/ at line \d+, column \d+:?$/, '')
    return { ok: false, line: pos?.line ?? null, col: pos?.col ?? null, message }
  }
}

/** A failed parse as one problem: `line 3, column 1: <why>`, so it reads beside a schema's. */
export function yamlProblem(failed: {
  line: number | null
  col: number | null
  message: string
}): string {
  if (failed.line === null) return failed.message
  return `line ${failed.line}${failed.col === null ? '' : `, column ${failed.col}`}: ${failed.message}`
}
