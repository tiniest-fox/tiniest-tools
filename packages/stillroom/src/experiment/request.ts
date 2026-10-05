import fs from 'node:fs'
import { z } from 'zod'
import { isObject } from '@tiniestfox/kit/json'
import { pathIn } from '../exhibit/files.ts'
import type { Row } from '../exhibit/table.ts'
import { parseYaml, yamlProblem } from './yaml.ts'

/*
 * A call step's request file: where the call goes, its headers, how long a response is
 * kept, how often a failed call is retried, and a `body:` tree. A placeholder that is a whole
 * value, `code: '{{a_code}}'`, becomes the row's value as it is — a string, a number, a nested
 * object — so nothing is spliced into JSON text and no quote in the value can break the body.
 * A placeholder inside a longer string is replaced by the value's text, which a bearer header
 * needs. `{{env.X}}` reads the environment, and is the only way a secret reaches a request.
 *
 * Read and checked with the pipeline, so a request file `check` accepts is one `run` sends.
 */

/** `{{ name }}`, `{{ nested.name }}` or `{{ env.NAME }}`. */
const NAMED = String.raw`\{\{\s*([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*)\s*\}\}`
const PLACEHOLDER = new RegExp(NAMED, 'g')
const WHOLE = new RegExp(`^${NAMED}$`)
/** A url's scheme and host, or a placeholder it opens with, which stands for them. */
const ORIGIN = new RegExp(String.raw`^(?:[A-Za-z][\w+.-]*://[^/?#]*|${NAMED})`)
const ENV = 'env.'

/** A dotted path into a response, such as `usage.input_tokens`. */
const PATH = /^[A-Za-z_$][\w$-]*(\.[A-Za-z_$][\w$-]*)*$/
const TOKEN_PATH = 'a token count is a dotted path into the response, such as usage.input_tokens'

/** A lifetime such as `30m`, `12h`, `1d` or `7d`. */
const LIFETIME = /^(\d+)(s|m|h|d)$/
const UNIT = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const

/** How long a response is kept when the request file says nothing: a day. */
const DEFAULT_LIFETIME = UNIT.d
/** How many times a call that may succeed later is sent again. */
const DEFAULT_RETRY = 2

const requestFile = z.strictObject({
  url: z.string().min(1),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  cache: z
    .string()
    .refine((c) => c === 'none' || LIFETIME.test(c), {
      message: 'cache is none, or a lifetime such as 12h, 1d or 7d',
    })
    .optional(),
  retry: z.number().int().nonnegative().optional(),
  tokens: z
    .strictObject({
      in: z.string().regex(PATH, { message: TOKEN_PATH }).optional(),
      out: z.string().regex(PATH, { message: TOKEN_PATH }).optional(),
    })
    .refine((t) => t.in !== undefined || t.out !== undefined, {
      message: 'tokens names in, out or both',
    })
    .optional(),
  body: z.unknown().optional(),
})

export interface CallRequest {
  readonly url: string
  readonly method: string
  readonly headers: Readonly<Record<string, string>>
  /** How long a response is kept, in milliseconds; `null` when nothing is cached. */
  readonly lifetime: number | null
  readonly retry: number
  /**
   * Where in a response its token counts are, as dotted paths; the call log records each one
   * named as `tokens_in` and `tokens_out`. `null` when the request names neither.
   */
  readonly tokens: { readonly in: string | null; readonly out: string | null } | null
  /** `undefined` when the request sends no body. */
  readonly body: unknown
  /** Every `env` name the request uses, so the run can refuse an unset one before it sends. */
  readonly env: readonly string[]
}

/** The request file a call step names, under the take, with every reason it cannot be used. */
export function readRequest(takeDir: string, written: string): CallRequest | string[] {
  const file = pathIn(takeDir, written)
  if (file === null) return ['a call step names a request file in the take']
  if (!fs.existsSync(file)) return [`no ${written} in this take`]
  const parsed = parseYaml(fs.readFileSync(file, 'utf8'))
  if (!parsed.ok) return [`${written}: ${yamlProblem(parsed)}`]
  const r = requestFile.safeParse(parsed.value)
  if (!r.success) {
    return r.error.issues.map((issue) => {
      const at = issue.path.map(String).join('.')
      return `${written}${at === '' ? '' : `: ${at}`}: ${issue.message}`
    })
  }
  const lifetime = lifetimeOf(r.data.cache)
  const headers = r.data.headers ?? {}
  const env = new Set<string>()
  const used = (name: string): void => {
    if (name.startsWith(ENV)) env.add(name.slice(ENV.length))
  }
  for (const text of [r.data.url, ...Object.values(headers)]) {
    for (const m of text.matchAll(PLACEHOLDER)) used(m[1] ?? '')
  }
  walkStrings(r.data.body, (text) => {
    for (const m of text.matchAll(PLACEHOLDER)) used(m[1] ?? '')
  })
  return {
    url: r.data.url,
    method: r.data.method ?? (r.data.body === undefined ? 'GET' : 'POST'),
    headers,
    lifetime,
    retry: r.data.retry ?? DEFAULT_RETRY,
    tokens:
      r.data.tokens === undefined
        ? null
        : { in: r.data.tokens.in ?? null, out: r.data.tokens.out ?? null },
    body: r.data.body,
    env: [...env].toSorted(),
  }
}

function lifetimeOf(cache: string | undefined): number | null {
  if (cache === undefined) return DEFAULT_LIFETIME
  const m = LIFETIME.exec(cache)
  if (m === null) return null
  const unit = m[2]
  return Number(m[1]) * (unit === 's' || unit === 'm' || unit === 'h' ? UNIT[unit] : UNIT.d)
}

function walkStrings(value: unknown, onText: (text: string) => void): void {
  if (typeof value === 'string') onText(value)
  else if (Array.isArray(value)) for (const v of value) walkStrings(v, onText)
  else if (isObject(value)) for (const v of Object.values(value)) walkStrings(v, onText)
}

/** A value at a dotted path, or `undefined` when there is none there. */
export function lookup(row: unknown, name: string): unknown {
  let value: unknown = row
  for (const part of name.split('.')) {
    if (!isObject(value) || !(part in value)) return undefined
    value = value[part]
  }
  return value
}

/** What fills a placeholder, or why the row cannot be sent. */
type Fill = (name: string) => { value: unknown; kept?: true } | { missing: string }

/**
 * Fills placeholders from a row and the environment. `secrets` decides what an `env`
 * placeholder becomes: its value, for the request that is sent, or the placeholder itself,
 * for the request that is written down — so a secret is never in the logged request at all,
 * rather than masked out of it afterwards.
 */
export function filler(row: Row, env: NodeJS.ProcessEnv, secrets: boolean): Fill {
  return (name) => {
    if (name.startsWith(ENV)) {
      const key = name.slice(ENV.length)
      if (!secrets) return { value: `{{env.${key}}}`, kept: true }
      const value = env[key]
      return value === undefined ? { missing: `env.${key} is not set` } : { value }
    }
    const value = lookup(row, name)
    return value === undefined ? { missing: `the row has no ${name}` } : { value }
  }
}

/** Why a row cannot be sent, kept apart from any value a placeholder could fill. */
class Missing {
  readonly why: string
  constructor(why: string) {
    this.why = why
  }
}

/** How a value is written into a url. */
const urlEncode = encodeURIComponent

/**
 * Every form a filled value takes in a request as it is sent: as written in a header or the
 * body, and URL-encoded in the url. The masker hides each of them, so a new encoding the
 * filler applies goes here or a server echoing it writes the secret out.
 */
export const sentForms = (value: string): string[] => [value, urlEncode(value)]

const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value)

/** A string with every placeholder replaced by its value's text. */
function fillText(text: string, fill: Fill, encode: (s: string) => string): string | Missing {
  // An object rather than a `let`: the replacer sets it, which narrowing cannot see.
  const state: { missing: string | null } = { missing: null }
  const out = text.replace(PLACEHOLDER, (_, name: string) => {
    const f = fill(name)
    if ('missing' in f) {
      state.missing ??= f.missing
      return ''
    }
    // A placeholder kept as itself for the written request is not encoded, so the logged url
    // reads `{{env.KEY}}` rather than its escaped form.
    return f.kept === true ? textOf(f.value) : encode(textOf(f.value))
  })
  return state.missing === null ? out : new Missing(state.missing)
}

/** A body tree with each whole-value placeholder replaced by the value as it is. */
function fillTree(value: unknown, fill: Fill): unknown {
  if (typeof value === 'string') {
    const whole = WHOLE.exec(value)
    if (whole === null) return fillText(value, fill, (s) => s)
    const f = fill(whole[1] ?? '')
    return 'missing' in f ? new Missing(f.missing) : f.value
  }
  if (Array.isArray(value)) {
    const items = value.map((v) => fillTree(v, fill))
    return items.find((v) => v instanceof Missing) ?? items
  }
  if (isObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      const filled = fillTree(v, fill)
      if (filled instanceof Missing) return filled
      out[k] = filled
    }
    return out
  }
  return value
}

export interface Filled {
  readonly url: string
  readonly headers: Record<string, string>
  readonly body: unknown
}

/**
 * The url for one row. A placeholder in the scheme and host, or one the url opens with, is
 * written as it is: it names where the call goes, such as a whole url a row holds, and
 * encoding it would turn `https://` into `https%3A%2F%2F`. Every placeholder after that fills
 * a path segment or a query value, and is encoded so a slash or `&` in a value stays inside it.
 */
function fillUrl(url: string, f: Fill): string | Missing {
  const origin = ORIGIN.exec(url)?.[0] ?? ''
  const head = fillText(origin, f, (s) => s)
  if (head instanceof Missing) return head
  const rest = fillText(url.slice(origin.length), f, urlEncode)
  return rest instanceof Missing ? rest : `${head}${rest}`
}

/** The request for one row, or why the row cannot be sent. */
export function requestFor(request: CallRequest, f: Fill): Filled | string {
  const url = fillUrl(request.url, f)
  if (url instanceof Missing) return url.why
  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(request.headers)) {
    const text = fillText(v, f, (s) => s)
    if (text instanceof Missing) return text.why
    headers[k] = text
  }
  const body = request.body === undefined ? undefined : fillTree(request.body, f)
  if (body instanceof Missing) return body.why
  return { url, headers, body }
}

/** JSON with every object's keys sorted, so two equal bodies are equal text. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (isObject(value)) {
    const keys = Object.keys(value).toSorted()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}
