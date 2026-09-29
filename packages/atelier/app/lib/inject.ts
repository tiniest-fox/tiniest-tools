/**
 * Injection — changing a component *inside* a host the round does not own.
 *
 * `atelier adopt` answers "where does the code I am editing come from". This
 * answers the other question: how does it reach the composition. A design
 * imports the real `Card` live, and replaces the `Button` two files below it
 * without copying either.
 *
 * The mechanism is `./jsx-inject.ts`, which the Vite plugin resolves in place of
 * `react/jsx-runtime` for host-repo files. Every element created down there
 * passes through `resolve()` on its way to React, so a rule can rewrite the type
 * wherever it is created — not where it is imported. That is why a swap reaches
 * through a file the design never mentions.
 *
 * A rule is `[target, replacement, condition?]` and there is exactly one rule
 * shape. `around()` and `inside()` produce replacements, so *adding* to a host is
 * written the same way as replacing part of it.
 *
 * NOTE — this module's principal consumers are design files in other
 * repositories, reached through `atelier/inject` and re-exported by
 * `.atelier/atelier.ts`. It is not free to change shape the way the rest of
 * `app/lib` is. There is no JSX in this file or in `jsx-inject.ts`, and both are
 * `.ts` rather than `.tsx` so the extension carries the rule: JSX here would
 * compile to a `react/jsx-runtime` import, which is the thing being replaced.
 *
 * Nothing in this repo imports either file — the plugin answers a specifier with
 * them — so both are listed in `knip.json`'s `entry` array. Remove them from it
 * and knip reports the whole feature as dead code.
 */
import { memo } from 'react'
import { Children, cloneElement, createElement, isValidElement } from 'react'
import type { ComponentType, CSSProperties, ReactElement, ReactNode } from 'react'
import { isObject } from '@tiniestfox/kit/json'

export type ElementProps = Record<string, unknown>
export type Tree = ReactElement<ElementProps>

/** What a rule swaps in: anything React can render as a type. */
type Replacement = (props: ElementProps) => ReactNode

const MEMO = Symbol.for('react.memo')
const FORWARD_REF = Symbol.for('react.forward_ref')

/* ── conditions ─────────────────────────────────────────────────────────── */

/**
 * A condition on the element being created. Conditions narrow a target; they are
 * not targets themselves, so `[Button, Danger, text('Confirm')]` restyles the
 * confirm *button* and leaves a heading reading "Confirm" alone.
 */
export type Condition = {
  readonly label: string
  readonly test: (props: ElementProps, type: unknown) => boolean
}

/** `[Button, Danger, when((p) => p['design'] === 'solid', 'primary')]` */
export function when(
  test: (props: ElementProps, type: unknown) => boolean,
  label = 'predicate',
): Condition {
  return { label: `when(${label})`, test }
}

/**
 * Match on the element's rendered label. Children are flattened first, so
 * `<Button><Icon/> Confirm</Button>` matches `text('Confirm')`.
 *
 * This is the text in the props, not on screen: a button styled
 * `text-transform: uppercase` still matches `'Confirm'`. And a label is content —
 * it moves with copy edits and does not survive translation, so `when()` on a
 * prop is the sturdier way to say the same thing when one exists.
 */
export function text(value: string | RegExp): Condition {
  const label = `text(${value instanceof RegExp ? String(value) : JSON.stringify(value)})`
  return {
    label,
    test: (props) => {
      const found = flatten(props['children'])
      return value instanceof RegExp ? value.test(found) : found === value
    },
  }
}

export function all(...parts: Condition[]): Condition {
  return {
    label: `all(${parts.map((p) => p.label).join(', ')})`,
    test: (props, type) => parts.every((p) => p.test(props, type)),
  }
}

export function any(...parts: Condition[]): Condition {
  return {
    label: `any(${parts.map((p) => p.label).join(', ')})`,
    test: (props, type) => parts.some((p) => p.test(props, type)),
  }
}

export function not(part: Condition): Condition {
  return { label: `not(${part.label})`, test: (props, type) => !part.test(props, type) }
}

function flatten(children: unknown): string {
  const parts: string[] = []
  const walk = (node: unknown): void => {
    if (node === null || node === undefined || typeof node === 'boolean') return
    if (typeof node === 'string' || typeof node === 'number') {
      parts.push(String(node))
      return
    }
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    if (isObject(node)) walk(isObject(node['props']) ? node['props']['children'] : undefined)
  }
  walk(children)
  return parts.join(' ').replace(/\s+/gu, ' ').trim()
}

/* ── decorations, as replacements ───────────────────────────────────────── */

type Decoration =
  | { readonly kind: 'around'; readonly fn: (element: ReactNode, props: ElementProps) => ReactNode }
  | { readonly kind: 'inside'; readonly fn: (tree: Tree, props: ElementProps) => ReactNode }

/**
 * Wrap the host. You get a layer outside its own root node — an overlay, a
 * frame, anything positioned relative to it — and the host stays a black box.
 */
export function around(fn: (element: ReactNode, props: ElementProps) => ReactNode): Decoration {
  return { kind: 'around', fn }
}

/**
 * Splice into the tree the host returned, so you can reach inside its own root
 * element. One component deep: you see what `Card` returned, in which
 * `CardActions` is an element you can target but not look inside — decorate that
 * too if you need to.
 *
 * The host is called as a plain function to get its tree, so it must be a plain
 * function component, and its hooks land on the injection's fiber.
 */
export function inside(fn: (tree: Tree, props: ElementProps) => ReactNode): Decoration {
  return { kind: 'inside', fn }
}

const isDecoration = (value: unknown): value is Decoration =>
  isObject(value) && (value['kind'] === 'around' || value['kind'] === 'inside')

/** Turn a decoration into the replacement function the slot machinery expects. */
function fromDecoration(target: unknown, decoration: Decoration): Replacement {
  if (decoration.kind === 'around') {
    // createElement, not JSX: JSX would re-enter the swap map and recurse.
    return (props) => decoration.fn(createElement(target as ComponentType, props), props)
  }
  if (typeof target !== 'function') {
    throw new Error(
      `inject: inside() needs a plain function component, got ${labelOf(target)}. Use around().`,
    )
  }
  const host = target as (props: ElementProps) => ReactNode
  return (props) => decoration.fn(host(props) as Tree, props)
}

/* ── tree helpers, for inside() ─────────────────────────────────────────── */

/** A component type, an intrinsic tag name, or a `where()` predicate object. */
export type Matcher = unknown

/** Match a child on anything: `where((el) => el.props['role'] === 'toolbar')`. */
export function where(predicate: (el: Tree) => boolean): { predicate: (el: Tree) => boolean } {
  return { predicate }
}

const childrenOf = (el: Tree): ReactNode[] => Children.toArray(el.props['children'] as ReactNode)

function matches(el: Tree, matcher: Matcher): boolean {
  if (isObject(matcher) && typeof matcher['predicate'] === 'function') {
    return (matcher['predicate'] as (candidate: Tree) => boolean)(el)
  }
  return el.type === matcher
}

export function append(el: Tree, ...nodes: ReactNode[]): Tree {
  return cloneElement(el, undefined, ...childrenOf(el), ...nodes)
}

export function prepend(el: Tree, ...nodes: ReactNode[]): Tree {
  return cloneElement(el, undefined, ...nodes, ...childrenOf(el))
}

export function withStyle(el: Tree, style: CSSProperties): Tree {
  const existing = (el.props['style'] ?? {}) as CSSProperties
  const merged: ElementProps = { style: { ...existing, ...style } }
  return cloneElement(el, merged)
}

/** Insert nodes just before the first descendant matching `matcher`. */
export function insertBefore(tree: Tree, matcher: Matcher, ...nodes: ReactNode[]): Tree {
  let done = false
  const walk = (node: ReactNode): ReactNode => {
    if (!isValidElement(node)) return node
    const el = node as Tree
    const kids = childrenOf(el)
    if (kids.length === 0) return el
    const out: ReactNode[] = []
    for (const kid of kids) {
      if (!done && isValidElement(kid) && matches(kid as Tree, matcher)) {
        out.push(...nodes)
        done = true
      }
      out.push(walk(kid))
    }
    return cloneElement(el, undefined, ...out)
  }
  return walk(tree) as Tree
}

/**
 * Hand each matching descendant to `fn` with its ordinal, so "the second one" is
 * expressible. Position is a fact inside a returned tree — unlike at the jsx
 * runtime, where it would be a guess about a creation stream React may replay.
 */
export function replaceWhere(
  tree: Tree,
  matcher: Matcher,
  fn: (el: Tree, index: number) => ReactNode,
): Tree {
  let seen = 0
  const walk = (node: ReactNode): ReactNode => {
    if (!isValidElement(node)) return node
    const el = node as Tree
    const kids = childrenOf(el)
    if (kids.length === 0) return el
    const out = kids.map((kid) => {
      if (!isValidElement(kid) || !matches(kid as Tree, matcher)) return walk(kid)
      const replaced = fn(kid as Tree, seen++)
      // Children.toArray keyed the originals; keep a key on the replacement.
      if (!isValidElement(replaced) || replaced.key !== null) return replaced
      return cloneElement(replaced as Tree, { key: (kid as Tree).key ?? `r${seen}` })
    })
    return cloneElement(el, undefined, ...out)
  }
  return walk(tree) as Tree
}

/* ── the registry ───────────────────────────────────────────────────────── */

type Rule = { readonly label: string; readonly to: unknown; readonly cond: Condition | undefined }
type Entry = readonly [unknown, unknown] | readonly [unknown, unknown, Condition]

/**
 * One slot per rule index. The element type React sees is `slot.component`, made
 * once and never again; the fresh closure is reached through `slot.current`,
 * which is a mutable field rather than part of the type.
 *
 * That split is the whole reason `inject()` can be called in the design's body.
 * Registering each render's closure directly as a component type would mint a new
 * type per render and remount the injected subtree on every knob tick.
 *
 * `slot.component` calls `current` as a plain function rather than making an
 * element of it, so there is one fiber whose output changes — the ordinary update
 * path. The cost is that hooks inside a replacement attach to that fiber and the
 * replacement does not appear in DevTools, so its hooks must be unconditional.
 */
type Slot = { current: Replacement; readonly component: ComponentType<ElementProps> }

const slots: Slot[] = []
let identity = new Map<unknown, Rule[]>()
let named: Array<Rule & { readonly key: string | RegExp | Condition }> = []

/**
 * Never cleared. Rebuilding `memo(slot.component)` per render would defeat the
 * slot mechanism at the one place it matters most — a pierced subtree would
 * remount on every keystroke. Keyed by wrapper, then by replacement, because a
 * wrapper's applicable rule is props-dependent but the rebuilt type is not.
 */
const rewrapped = new WeakMap<object, WeakMap<object, unknown>>()

/** Monotonic for the realm's lifetime: what drives the never-fired lint. */
const everFired = new Set<string>()

let registered: string[] = []
let hits = new Map<string, number>()
let pierced = new Map<string, string>()
let untouched = new Set<string>()

/**
 * The runaway guard's counter, kept apart from `hits` so it measures one render
 * rather than a session. A module-scope `inject()` accumulates hits forever and
 * would otherwise trip the guard on render 200 for no reason. Element creation
 * for one render happens inside one synchronous task, so a microtask is a
 * faithful fence wherever `inject()` was called.
 */
const burst = new Map<string, number>()
let fenced = false
const RUNAWAY = 1000

/** Register this design's rules. Call in the design body, above the `return`. */
export function inject(entries: readonly Entry[]): void {
  identity = new Map()
  named = []
  registered = []
  hits = new Map()
  pierced = new Map()
  untouched = new Set()

  entries.forEach(([target, replacement, cond], index) => {
    const label =
      cond === undefined ? targetLabel(target) : `${targetLabel(target)} + ${cond.label}`
    registered.push(label)
    const rule: Rule = { label, to: stabilise(index, target, replacement), cond }

    if (typeof target === 'string' || target instanceof RegExp || isCondition(target)) {
      named.push({ ...rule, key: target })
      return
    }
    const existing = identity.get(target)
    if (existing === undefined) identity.set(target, [rule])
    else existing.push(rule)
  })
}

const isCondition = (value: unknown): value is Condition =>
  isObject(value) && typeof value['test'] === 'function' && typeof value['label'] === 'string'

function stabilise(index: number, target: unknown, replacement: unknown): unknown {
  const fn = isDecoration(replacement)
    ? fromDecoration(target, replacement)
    : typeof replacement === 'function' && !isClassComponent(replacement)
      ? (replacement as Replacement)
      : null

  // memo/forwardRef objects and classes cannot be called as functions, and
  // anything of that shape was built at module scope, so it is already stable.
  if (fn === null) return replacement

  const existing = slots[index]
  if (existing !== undefined) {
    existing.current = fn
    return existing.component
  }
  const slot: Slot = {
    current: fn,
    component: (props: ElementProps) => slot.current(props),
  }
  slot.component.displayName = `inject#${index}`
  slots[index] = slot
  return slot.component
}

const isClassComponent = (fn: unknown): boolean =>
  typeof fn === 'function' &&
  isObject((fn as { prototype?: unknown }).prototype) &&
  (fn as { prototype: Record<string, unknown> }).prototype['isReactComponent'] !== undefined

/* ── matching ───────────────────────────────────────────────────────────── */

export function labelOf(type: unknown): string {
  if (type === null || type === undefined) return String(type)
  if (typeof type === 'string') return `<${type}>`
  if (typeof type === 'function') {
    const fn = type as { displayName?: string; name?: string }
    return fn.displayName ?? fn.name ?? 'anonymous'
  }
  if (isObject(type)) {
    if (type['$$typeof'] === MEMO) return `memo(${labelOf(type['type'])})`
    if (type['$$typeof'] === FORWARD_REF) return `forwardRef(${labelOf(type['render'])})`
  }
  return 'unknown'
}

function targetLabel(target: unknown): string {
  if (target instanceof RegExp) return String(target)
  if (typeof target === 'string') return JSON.stringify(target)
  if (isCondition(target)) return target.label
  return labelOf(target)
}

function take(rule: Rule, value: unknown): unknown {
  const n = (burst.get(rule.label) ?? 0) + 1
  if (n > RUNAWAY) {
    throw new Error(
      `inject: rule ${rule.label} fired ${n} times in one render — ` +
        `its replacement almost certainly matches the rule itself.`,
    )
  }
  burst.set(rule.label, n)
  hits.set(rule.label, (hits.get(rule.label) ?? 0) + 1)
  everFired.add(rule.label)
  if (!fenced) {
    fenced = true
    queueMicrotask(() => {
      burst.clear()
      fenced = false
    })
  }
  return value
}

/** Rebuild the same wrapper around a replacement, cached for the realm's life. */
function rewrap(wrapper: Record<string, unknown>, replacement: unknown): unknown {
  let byReplacement = rewrapped.get(wrapper)
  if (byReplacement === undefined) {
    byReplacement = new WeakMap()
    rewrapped.set(wrapper, byReplacement)
  }
  if (!isObject(replacement) && typeof replacement !== 'function') return replacement
  const key = replacement as object
  const hit = byReplacement.get(key)
  if (hit !== undefined) return hit
  // forwardRef is not rebuilt: in React 19 a ref is an ordinary prop, so a plain
  // replacement receives it without the wrapper.
  const built =
    wrapper['$$typeof'] === MEMO ? memo(replacement as ComponentType<ElementProps>) : replacement
  byReplacement.set(key, built)
  return built
}

/** The rules registered against whatever a memo/forwardRef wrapper wraps. */
function throughWrapper(wrapper: Record<string, unknown>): Rule[] | undefined {
  const kind = wrapper['$$typeof']
  if (kind !== MEMO && kind !== FORWARD_REF) return undefined
  const inner = kind === MEMO ? wrapper['type'] : wrapper['render']
  return identity.get(inner) ?? (isObject(inner) ? throughWrapper(inner) : undefined)
}

const passes = (rule: Rule, type: unknown, props: ElementProps): boolean =>
  rule.cond === undefined || rule.cond.test(props, type)

/**
 * Called for every element created in a host-repo file. Returns its argument
 * untouched when no rule is registered, which is what makes the shim safe to
 * apply to every round in the repo including finished ones.
 *
 * @internal — `jsx-inject.ts` is the only legitimate caller.
 */
export function resolve(type: unknown, props: unknown): unknown {
  if (identity.size === 0 && named.length === 0) return type
  const elementProps: ElementProps = isObject(props) ? props : {}

  for (const rule of identity.get(type) ?? []) {
    if (passes(rule, type, elementProps)) return take(rule, rule.to)
  }

  if (isObject(type)) {
    for (const rule of throughWrapper(type) ?? []) {
      if (!passes(rule, type, elementProps)) continue
      pierced.set(labelOf(type), rule.label)
      return take(rule, rewrap(type, rule.to))
    }
  }

  // Never match an intrinsic by name or condition: a rule like /button/i would
  // swallow the <button> its own replacement renders and recurse forever.
  if (typeof type === 'string') return type

  for (const rule of named) {
    if (!matchesKey(rule.key, type, elementProps)) continue
    if (!passes(rule, type, elementProps)) continue
    if (rule.to === type) break // a replacement matching its own rule
    return take(rule, rule.to)
  }

  const label = labelOf(type)
  if (label !== 'unknown') untouched.add(label)
  return type
}

function matchesKey(key: string | RegExp | Condition, type: unknown, props: ElementProps): boolean {
  if (isCondition(key)) return key.test(props, type)
  const label = labelOf(type)
  return key instanceof RegExp ? key.test(label) : key === label
}

/* ── the report ─────────────────────────────────────────────────────────── */

export type InjectReport = {
  registered: string[]
  fired: Record<string, number>
  missed: string[]
  pierced: Record<string, string>
  untouched: string[]
}

/** Read after the commit, by `app/frame.tsx`. */
export function getInjectReport(): InjectReport {
  return {
    registered: [...registered],
    fired: Object.fromEntries(hits),
    missed: registered.filter((label) => !everFired.has(label)),
    pierced: Object.fromEntries(pierced),
    untouched: [...untouched],
  }
}
