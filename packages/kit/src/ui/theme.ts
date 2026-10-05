import { blend, contrast, mix, readableOn } from './colour.ts'
import { SYNTAX_HUES, type SyntaxHue } from './syntax.ts'

/*
 * The shared palette, and the one function that turns a tool's config into the `--tf-*`
 * custom properties every shared rule reads. Settled in the design-language study
 * (`.atelier/2026-09/design-language/2026-09-29-final/`), whose `unify()` this ports.
 *
 * What a tool chooses is small on purpose: a ground, an accent and an accent serif. The
 * neutrals, the supporting hues and the two shared faces are the same for everyone, so a
 * third tool gets a basic UI with its own feel by writing a config and nothing else.
 *
 * Every shade that depends on a choice is derived here rather than written out, so a new
 * accent gets a legible text shade without anyone doing the arithmetic. The values the
 * study measured are pinned by `test/ui-theme.test.ts`; a change that moves one moves the
 * design, and the test is where that is noticed.
 */

export type Scheme = 'light' | 'dark'

/** Paper is warm and quiet (atelier); white is clarity first (walkdown). */
export type Ground = 'paper' | 'white'

/** The supporting hues. Named for walkdown's claim kinds, which were their first use. */
export type HueName = 'tradeoff' | 'open' | 'risk' | 'breaking' | 'measured'
export const HUES: readonly HueName[] = ['tradeoff', 'open', 'risk', 'breaking', 'measured']

/** A colour given for each scheme. */
export interface Pair {
  readonly light: string
  readonly dark: string
}

export interface ToolConfig {
  readonly ground: Ground
  /** A fill, not a text colour: its text shade is solved from it. */
  readonly accent: Pair
  /** The tool's own serif, for the words it chooses to set in one. */
  readonly serif: { readonly family: string; readonly weight: number }
  /**
   * Colours the tool needs and the shared palette does not have, emitted beside the
   * shared ones as `--tf-color-<name>`. A name the palette already uses is refused rather
   * than silently overridden, because a shared rule reading it would then disagree
   * between tools.
   */
  readonly additions?: Readonly<Record<string, Pair>>
}

/**
 * Graphite: walkdown's pure greys, picked for both tools in the study's second round. The
 * grounds are the config's choice and the same four values under any ramp; the dark ones
 * keep a trace of their light ground's temperature. Raised is white on a paper ground and a
 * step off white on a white one, which is why it is not one value in light.
 */
export const GRAPHITE = {
  light: {
    paper: '#f7f6f3',
    white: '#ffffff',
    raisedOnPaper: '#ffffff',
    raisedOnWhite: '#f9f9f9',
    sunk: '#f1f1f1',
    rule: '#dfdfdf',
    ruleStrong: '#b6b6b6',
    ink: '#0a0a0a',
    muted: '#6e6e6e',
    faint: '#9a9a9a',
  },
  dark: {
    paper: '#131312',
    white: '#0a0a0b',
    raised: '#161617',
    sunk: '#1d1d1e',
    rule: '#353536',
    ruleStrong: '#6a6a6b',
    ink: '#fafafa',
    muted: '#828283',
    faint: '#5f5f60',
  },
} as const

/** Each hue's fill: walkdown's, and in dark the same hue's 400. */
export const HUE_FILL: Readonly<Record<Scheme, Readonly<Record<HueName, string>>>> = {
  light: {
    tradeoff: '#8b5cf6',
    open: '#10b981',
    risk: '#f59e0b',
    breaking: '#e11d48',
    measured: '#3b82f6',
  },
  dark: {
    tradeoff: '#a78bfa',
    open: '#34d399',
    risk: '#fbbf24',
    breaking: '#fb7185',
    measured: '#60a5fa',
  },
}

/** Diff lines, GitHub's: already measured against their own grounds, so not derived. */
const DIFF = {
  light: { added: '#116329', addedBg: '#e9f7ec', removed: '#a40e26', removedBg: '#fdecec' },
  dark: { added: '#56d364', addedBg: '#12261a', removed: '#f47067', removedBg: '#2d1517' },
} as const

/*
 * Syntax colour (`syntax.ts`), from walkdown's annotated-code round, the first tool to set
 * code in colour. Light is GitHub Light's hues (keyword #cf222e, string #0a3069, number and
 * constant #0550ae, JSX tag #116329, capitalised name #953800, call #8250df, comment
 * #6e7781), each mixed toward black until it clears 4.5:1 on `added-bg` and on `removed-bg`,
 * since a diff colours a removed line too; call and comment are the two that moved. Dark is
 * GitHub Dark's, as published: each already clears 4.5:1 on the dark diff grounds and on
 * `raised`. Not derived from a config, for the reason the diff lines are not: they were
 * measured against grounds every tool shares. Nobody has looked at dark.
 *
 * `rule` and `hole`, pseudo-code's own, are the rules-pseudo experiment's: an orange for a
 * rules line, beside the keyword's red without being it, and a teal for a hole. Each clears
 * 4.5:1 on the same grounds as written.
 */
export const SYNTAX: Readonly<Record<Scheme, Readonly<Record<SyntaxHue, string>>>> = {
  light: {
    keyword: '#cf222e',
    string: '#0a3069',
    constant: '#0550ae',
    tag: '#116329',
    name: '#953800',
    call: '#7f4edb',
    comment: '#656d77',
    rule: '#ad4f05',
    hole: '#0b766a',
  },
  dark: {
    keyword: '#ff7b72',
    string: '#a5d6ff',
    constant: '#79c0ff',
    tag: '#7ee787',
    name: '#ffa657',
    call: '#d2a8ff',
    comment: '#8b949e',
    rule: '#f3a660',
    hole: '#63d6c3',
  },
}

/** The faces every tool shares, bundled by `fonts.css`. The serif is the config's. */
export const FACES = {
  body: "'Instrument Sans', system-ui, sans-serif",
  mono: "'Monaspace Neon', ui-monospace, 'SF Mono', Menlo, monospace",
} as const

/** The WCAG bar every text shade here is solved to. */
export const TEXT_CONTRAST = 4.5

/*
 * How far a hue sits over the ground. A tint is a row at rest, a hover the same row under
 * the pointer, and a wash a tag's ground — the deepest a hue's text is set on, so the text
 * shade is solved against it rather than against the hover.
 */
const TINT = 0.04
const HOVER = 0.07
const WASH = 0.12
/** Hover on an accent fill moves this far away from the ground. */
const ACCENT_HOVER = 0.18
/*
 * Plain code is the tradeoff hue made quieter: its wash laid this far over `sunk`, and its
 * text moved this far toward `ink`. Chosen by eye in the stillroom overview study
 * (`.atelier/2026-10/stillroom-overview/2026-10-04-final/`), where the bare wash and text
 * read as a highlight rather than as code. The ink is not solved like a hue's text because
 * moving toward `ink` on a lighter ground only gains contrast, which the test pins.
 */
const CODE_GROUND = 0.4
const CODE_INK = 0.45

/**
 * The least mix of `colour` toward `to` that clears the bar on every ground given, in
 * steps of 1% — so the shade is the lightest (in light) or darkest (in dark) that passes,
 * not a guess. Falls through to `to` itself, which clears any bar a ground can be held to.
 */
export function solveText(colour: string, to: string, grounds: readonly string[]): string {
  for (let step = 0; step <= 100; step += 1) {
    const c = mix(colour, to, step / 100)
    if (grounds.every((g) => contrast(c, g) >= TEXT_CONTRAST)) return c
  }
  return to
}

export interface HueShades {
  readonly fill: string
  readonly tint: string
  readonly hover: string
  /** The deepest ground the text shade is cleared on; plain code's ground starts from it. */
  readonly wash: string
  readonly text: string
}

/**
 * One hue's shades over a ground. The text shade is cleared on both grounds and on the
 * wash over each, not only this config's, so a hue's text is one value whichever tool
 * sets it — a tool that moves ground does not quietly change its hue text.
 */
function hueShades(fill: string, ground: string, scheme: Scheme): HueShades {
  const grounds = [GRAPHITE[scheme].paper, GRAPHITE[scheme].white]
  const washes = grounds.map((g) => blend(fill, WASH, g))
  return {
    fill,
    tint: blend(fill, TINT, ground),
    hover: blend(fill, HOVER, ground),
    wash: blend(fill, WASH, ground),
    text: solveText(fill, scheme === 'dark' ? '#ffffff' : '#000000', [...grounds, ...washes]),
  }
}

export interface Tokens {
  readonly scheme: Scheme
  readonly ground: string
  readonly raised: string
  readonly sunk: string
  readonly rule: string
  readonly ruleStrong: string
  readonly ink: string
  /** Labels and secondary text. Clears 4.5:1 on both grounds. */
  readonly muted: string
  /** Fails as text (2.6:1 on paper). For marks nobody has to read. */
  readonly faint: string
  readonly accent: string
  readonly accentHover: string
  readonly onAccent: string
  readonly accentText: string
  readonly hues: Readonly<Record<HueName, HueShades>>
  /** Plain code's text and ground, from the tradeoff hue. */
  readonly code: string
  readonly codeBg: string
  readonly added: string
  readonly addedBg: string
  readonly removed: string
  readonly removedBg: string
  readonly syntax: Readonly<Record<SyntaxHue, string>>
  readonly additions: Readonly<Record<string, string>>
}

/** What a tool's config and the shared palette make together, in one scheme. */
export function tokensFor(config: ToolConfig, scheme: Scheme): Tokens {
  const n = GRAPHITE[scheme]
  const dark = scheme === 'dark'
  const ground = config.ground === 'paper' ? n.paper : n.white
  const raised = dark
    ? GRAPHITE.dark.raised
    : config.ground === 'paper'
      ? GRAPHITE.light.raisedOnPaper
      : GRAPHITE.light.raisedOnWhite
  const toward = dark ? '#ffffff' : '#000000'
  const accent = config.accent[scheme]
  const hues = {
    tradeoff: hueShades(HUE_FILL[scheme].tradeoff, ground, scheme),
    open: hueShades(HUE_FILL[scheme].open, ground, scheme),
    risk: hueShades(HUE_FILL[scheme].risk, ground, scheme),
    breaking: hueShades(HUE_FILL[scheme].breaking, ground, scheme),
    measured: hueShades(HUE_FILL[scheme].measured, ground, scheme),
  }
  const additions = Object.fromEntries(
    Object.entries(config.additions ?? {}).map(([name, pair]) => [name, pair[scheme]]),
  )
  return {
    scheme,
    ground,
    raised,
    sunk: n.sunk,
    rule: n.rule,
    ruleStrong: n.ruleStrong,
    ink: n.ink,
    muted: n.muted,
    faint: n.faint,
    accent,
    accentHover: mix(accent, toward, ACCENT_HOVER),
    onAccent: readableOn(accent),
    // Cleared on both grounds and on raised, where an accent word most often sits.
    accentText: solveText(accent, toward, [n.paper, n.white, raised]),
    hues,
    code: mix(hues.tradeoff.text, n.ink, CODE_INK),
    codeBg: blend(hues.tradeoff.wash, CODE_GROUND, n.sunk),
    ...DIFF[scheme],
    syntax: SYNTAX[scheme],
    additions,
  }
}

const kebab = (s: string): string => s.replaceAll(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/**
 * The custom properties a config sets in one scheme, by name. The faces are here too,
 * so one declaration block is everything that differs between tools.
 */
export function properties(config: ToolConfig, scheme: Scheme): Map<string, string> {
  const t = tokensFor(config, scheme)
  const props = new Map<string, string>()
  const colour = (name: string, value: string): void => {
    props.set(`--tf-color-${name}`, value)
  }
  const named = [
    'ground',
    'raised',
    'sunk',
    'rule',
    'ruleStrong',
    'ink',
    'muted',
    'faint',
    'accent',
    'accentHover',
    'onAccent',
    'accentText',
    'added',
    'addedBg',
    'removed',
    'removedBg',
  ] as const
  for (const key of named) colour(kebab(key), t[key])
  for (const h of HUES) {
    const s = t.hues[h]
    colour(h, s.fill)
    colour(`${h}-tint`, s.tint)
    colour(`${h}-hover`, s.hover)
    colour(`${h}-wash`, s.wash)
    colour(`${h}-text`, s.text)
  }
  // Warning is the risk hue, not a colour of its own.
  colour('warn', t.hues.risk.fill)
  colour('warn-tint', t.hues.risk.tint)
  colour('warn-text', t.hues.risk.text)
  colour('code', t.code)
  colour('code-bg', t.codeBg)
  for (const hue of SYNTAX_HUES) colour(`syntax-${hue}`, t.syntax[hue])
  for (const [name, value] of Object.entries(t.additions)) {
    if (props.has(`--tf-color-${name}`)) {
      throw new Error(`addition "${name}" is already a shared colour`)
    }
    colour(name, value)
  }
  props.set('--tf-font-body', FACES.body)
  props.set('--tf-font-mono', FACES.mono)
  props.set('--tf-font-serif', config.serif.family)
  props.set('--tf-font-weight-serif', String(config.serif.weight))
  return props
}

function block(selector: string, props: Map<string, string>, indent: string): string {
  const lines = [...props].map(([k, v]) => `${indent}  ${k}: ${v};`)
  return `${indent}${selector} {\n${lines.join('\n')}\n${indent}}`
}

/**
 * The stylesheet a tool loads for its theme: light on `selector`, and dark on the same
 * selector when the system asks for it. Both tools follow the OS and have no theme control
 * of their own, so there is no class to switch the scheme by.
 */
export function themeCss(config: ToolConfig, selector = ':root'): string {
  const light = block(selector, properties(config, 'light'), '')
  const dark = block(selector, properties(config, 'dark'), '  ')
  return `${light}\n\n@media (prefers-color-scheme: dark) {\n${dark}\n}\n`
}
