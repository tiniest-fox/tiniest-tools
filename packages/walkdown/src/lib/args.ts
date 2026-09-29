/** What one `--flag` can hold. A repeated key collapses into an array. */
export type FlagValue = string | boolean

export type Flags = Record<string, FlagValue | FlagValue[]>

export type ParsedArgs = { flags: Flags; positional: string[] }

export type ParseOptions = {
  /** Keys that never consume the next argument, so `--json list` still lists. */
  booleans?: string[]
}

/**
 * Small argv parser. `--flag`, `--key value`, `--key=value`, and repeated keys
 * collapse into an array.
 */
export function parseArgs(argv: string[], options: ParseOptions = {}): ParsedArgs {
  const booleans = options.booleans ?? []

  const flags: Flags = {}
  const positional: string[] = []

  const set = (key: string, value: FlagValue): void => {
    const existing = flags[key]
    if (existing === undefined) flags[key] = value
    else flags[key] = Array.isArray(existing) ? [...existing, value] : [existing, value]
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === undefined) continue

    if (!arg.startsWith('-') || arg === '-') {
      positional.push(arg)
      continue
    }

    const bare = arg.replace(/^--?/, '')
    const eq = bare.indexOf('=')
    const key = eq < 0 ? bare : bare.slice(0, eq)
    const inline = eq < 0 ? null : bare.slice(eq + 1)
    const next = argv[i + 1]

    if (inline !== null) {
      set(key, inline)
    } else if (booleans.includes(key)) {
      set(key, true)
    } else if (next !== undefined && !next.startsWith('-')) {
      set(key, next)
      i++
    } else {
      set(key, true)
    }
  }

  return { flags, positional }
}

/**
 * A flag's value as text: undefined when it was absent, and also when it was a
 * bare `--flag` with nothing after it. Last one wins if it was passed twice.
 */
export function asString(value: FlagValue | FlagValue[] | undefined): string | undefined {
  const last = Array.isArray(value) ? value.at(-1) : value
  return typeof last === 'string' ? last : undefined
}

export function asBoolean(value: FlagValue | FlagValue[] | undefined): boolean {
  const last = Array.isArray(value) ? value.at(-1) : value
  return last === true
}
