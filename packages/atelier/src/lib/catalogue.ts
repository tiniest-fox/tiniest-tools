/**
 * The catalogue: every component a repo declares, and the knobs its props type implies.
 *
 * **Nothing here is generated and nothing is written.** A catalogue entry is a component
 * plus what the checker says about it, resolved when asked. That is the whole argument
 * for the shape: a generated file per component is a file that goes stale the moment the
 * component moves, and something has to notice — which is exactly the upkeep debt the
 * rest of this tool refuses.
 *
 * ## Why the TypeScript API and not a regex
 *
 * The rest of `src/` parses with a regex and says so; `inject`'s export-name guess is one
 * and is printed rather than trusted, because getting it wrong is visible. This cannot
 * work that way. A prop's type is the *contract*, and the useful half of it is never
 * written at the call site: `variant?: Variant` says nothing until `Variant` is resolved
 * to the four strings it is, and that resolution crosses files, packages and
 * `Schema.Schema.Type<typeof X>`. Measured against one real client: the checker reaches
 * imported interfaces, aliased unions and workspace DTOs without special-casing any of
 * them, and a full walk of 56 components costs about 650ms cold.
 *
 * `notes/2026-08/deriving-a-panel.md` holds the measurements and the five findings that
 * shaped the code below — each of which was a silent wrong answer before it was a rule.
 *
 * ## The API is `typescript/unstable/sync`, and that word is the bet
 *
 * TypeScript 7 is the native compiler: `ts.createProgram` does not exist and the package
 * ships no JS compiler API. What it ships instead is an IPC client to the Go binary,
 * carrying a full checker. It is explicitly unstable and there is no version to retreat
 * to, since the host repos are already on 7.
 *
 * The host's own copy is preferred over ours. A checker one minor behind the tsconfig it
 * is reading is a class of wrong answer nobody would think to look for.
 */

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { messageOf } from '@tiniestfox/kit/errors'
import { isObject } from '@tiniestfox/kit/json'

/* ------------------------------------------------------------------ the shape */

/**
 * What a knob is, structurally.
 *
 * Deliberately a copy of the browser's `Control` rather than an import of it: `src/` is
 * Node and `app/` is a bundle, they never import each other, and everything the viewer
 * learns about a host arrives through the virtual manifest. So this is the wire format,
 * and the two halves are kept in step by the manifest lint rather than by the compiler.
 */
/**
 * `only` names the branches a prop belongs to, and is absent when it belongs to all.
 *
 * A component with union props — `AsButton | AsLink` — is one component with one shape
 * per branch, not two components. So it is one entry, and the branch becomes a knob: the
 * props both shapes share are always there, and the ones that are not hang off a `when`
 * pointing at it. Which is what a discriminated union already is — a choice — expressed
 * as the thing the panel already has for choices.
 */
type Only = { only?: string[] }

export type Knob = Only &
  (
    | { name: string; type: 'text'; default: string; optional: boolean; absent?: string }
    | { name: string; type: 'number'; default: number; optional: boolean; absent?: string }
    | { name: string; type: 'toggle'; default: boolean; optional: boolean; absent?: string }
    | {
        name: string
        type: 'enum'
        options: Record<string, string>
        default: string
        optional: boolean
        absent?: string
      }
    | {
        name: string
        type: 'fixture'
        /**
         * Label → the fixture ids to send under it, `<file>#<export>`.
         *
         * A list of ids rather than one because an array-valued prop takes several: `all`
         * sends every match and each name sends itself alone. One shape covers both, and
         * the chrome does not have to know which case it is looking at until it sends.
         */
        options: Record<string, string[]>
        default: string
        optional: boolean
        /** The prop is an array, so what goes on the wire is one. */
        list: boolean
        /** The files the options came from — what the hint names, so `{}` need not. */
        from: string[]
      }
  )

/** A prop the panel cannot hold, and what the entry does about it instead. */
/**
 * One shape a component's props can take, and what stops that shape rendering.
 *
 * `blockedBy` is per-branch because blocking is: a `Button` needing an unsupplyable `to`
 * as a link still renders as a button. So the entry is not blocked, it opens on a branch
 * that works, and the branch that does not says so on its own option.
 */
export type Branch = { label: string; blockedBy: string | null }

export type Fixed = Only &
  (
    | { name: string; kind: 'callback' }
    | { name: string; kind: 'component'; required: boolean }
    | { name: string; kind: 'const'; value: string }
  )

export type Entry = {
  /** `components/Chip`, and the address: `?cat=components/Chip`. */
  id: string
  /** The exported name, or the file's stem for a default export. */
  name: string
  file: string
  isDefault: boolean
  /**
   * The named shapes this component's props can take — `['AsButton', 'AsLink']` — or
   * empty when there is only one. The chrome turns these into a knob and gates the props
   * that do not belong to every branch on it.
   */
  branches: Branch[]
  knobs: Knob[]
  fixed: Fixed[]
  /** Present → the entry cannot render without a preview supplying this. */
  blockedBy: string | null
}

export type Survey = {
  entries: Entry[]
  skipped: { id: string; why: string }[]
  /** Every fixture file found, relative to the root — what the chrome imports. */
  fixtures: string[]
  ms: number
}

/* ------------------------------------------------------------------ the walk */

/** Every `.tsx` under the included paths, minus tests and the previews themselves. */
export function componentFiles(root: string, include: string[], exclude: string[]): string[] {
  const out: string[] = []
  const skip = (file: string): boolean =>
    file.endsWith('.test.tsx') ||
    file.endsWith('.preview.tsx') ||
    file.endsWith('.fixtures.tsx') ||
    exclude.some((pattern) => file.includes(pattern))

  const walk = (dir: string): void => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.tsx') && !skip(full)) out.push(full)
    }
  }

  for (const rel of include) walk(path.resolve(root, rel))
  return out.toSorted()
}

/**
 * Every `*.fixtures.ts` in the TypeScript project, which is a wider net than the include
 * paths on purpose.
 *
 * **The boundary is the project, not a directory this picked.** A fixture has to be typed
 * by the same checker that typed the props, or there is nothing to match it against — so
 * the one real constraint is that it sits inside the tsconfig being opened, and inventing
 * a second, tighter rule on top of that would be a convention nobody decided on. It also
 * has to be a wider net than `include` to be useful at all: a repo whose catalogue points
 * at `client/src/components` and `client/src/features` has no place to put a shared
 * fixture that either of those would find.
 *
 * `node_modules` is skipped because a walk from the project root reaches it and a
 * dependency shipping this suffix is not offering us fixtures.
 */
export function fixtureFiles(dir: string): string[] {
  const out: string[] = []

  const walk = (at: string): void => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(at, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const full = path.join(at, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.fixtures\.tsx?$/.test(entry.name)) out.push(full)
    }
  }

  walk(dir)
  return out.toSorted()
}

/* ------------------------------------------------- the checker, loaded carefully */

type Session = {
  updateSnapshot: (params: { openProjects: string[] }) => {
    getProject: (config: string) => Project | undefined
    getProjects: () => Project[]
  }
  close: () => void
}

type Api = { API: new (options: { cwd: string }) => Session } & Record<string, unknown>

/**
 * Narrowed rather than asserted. This is the one place the tool meets a module with no
 * types at all, so it is the one place worth checking what came back instead of promising
 * it — an unstable API that stops exporting `API` should say so here rather than three
 * frames deeper.
 */
function isApi(value: unknown): value is Api {
  return isObject(value) && typeof value['API'] === 'function'
}

/** The host's TypeScript if it has one, ours if not, and a clear error if neither works. */
export async function loadChecker(root: string): Promise<Api> {
  const local = path.join(root, 'node_modules/typescript/dist/api/sync/api.js')
  if (fs.existsSync(local)) {
    const mod: unknown = await import(local)
    if (isApi(mod)) return mod
    throw new Error(`${local} does not export the TypeScript API this needs`)
  }

  try {
    const require = createRequire(import.meta.url)
    const mod: unknown = await import(require.resolve('typescript/unstable/sync'))
    if (isApi(mod)) return mod
    throw new Error('typescript/unstable/sync does not export the API this needs')
  } catch (err) {
    throw new Error(
      `no TypeScript API available — the catalogue derives knobs from your props types and needs one.\n` +
        `  looked for ${local}\n` +
        `  and for typescript/unstable/sync alongside atelier\n` +
        `  ${messageOf(err)}`,
      { cause: err },
    )
  }
}

/* --------------------------------------------------------- destructuring defaults */

/**
 * What the component renders when the prop is absent, read from its own parameter
 * destructuring — `dot = true`, `tone = 'neutral'`, `rows = 1`.
 *
 * This is the top of the value ladder and the only rung that is *authoritative*: a call
 * site tells you what one screen passes, and this tells you what the component does when
 * nobody passes anything. Measured on one real client, eleven components have one that is
 * not false or empty, which is exactly the set a two-state knob lies about.
 *
 * A regex, and allowed to be: it is looking for a literal beside a name in a file it has
 * already resolved, it fails by finding nothing, and finding nothing is the common case.
 */
export function absentValues(source: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of source.matchAll(
    /\b([a-zA-Z_$][\w$]*)\s*=\s*(true|false|-?\d+(?:\.\d+)?|"[^"]*"|'[^']*')\s*[,}]/g,
  )) {
    const [, name, value] = m
    if (name === undefined || value === undefined) continue
    if (!out.has(name)) out.set(name, value.replace(/^['"]|['"]$/g, ''))
  }
  return out
}

/* ------------------------------------------------------ the surface we depend on */

/**
 * The part of `typescript/unstable/sync` this uses, written out.
 *
 * The package ships no types we can import, so this is both the cast target and the
 * honest statement of how much unstable API the catalogue is standing on. If a version
 * bump breaks the walk, this list is what to diff against.
 */
type TsType = { flags: number; getTypes?: () => TsType[] }
type TsSymbol = { name: string; flags: number; declarations?: { path: string }[] }
type Checker = {
  getSymbolAtLocation: (node: unknown) => TsSymbol | undefined
  getExportsOfModule: (symbol: TsSymbol) => TsSymbol[] | undefined
  getTypeOfSymbol: (symbol: TsSymbol) => TsType | undefined
  getSignaturesOfType: (type: TsType, kind: number) => { length: number }[] | undefined
  getReturnTypeOfSignature: (signature: unknown) => TsType | undefined
  getParameterType: (signature: unknown, index: number) => TsType | undefined
  getPropertiesOfType: (type: TsType) => TsSymbol[] | undefined
  getNonNullableType: (type: TsType) => TsType | undefined
  typeToString: (type: TsType) => string
  /**
   * The three that make fixtures possible, and the reason matching is structural.
   *
   * Keying a fixture registry on a type *name* was the obvious design and cannot work:
   * the props these are for are Schema-derived and print as a page of structure rather
   * than as `Trak`, so there is no name to key on. Assignability sidesteps that entirely —
   * and it is exact, which was checked rather than assumed. Two predictions made against
   * it were wrong and it was right both times.
   */
  isTypeAssignableTo: (source: TsType, target: TsType) => boolean
  isArrayType: (type: TsType) => boolean
  getTypeArguments: (type: TsType) => TsType[] | undefined
}
type Project = { checker: Checker; program: { getSourceFile: (file: string) => unknown } }

/**
 * The flag values are **read off the module, never written down here.**
 *
 * They were hardcoded from classic TypeScript's `TypeFlags` first, and every one of them
 * is different in this API — `String` is 32 rather than 4, `Union` is 134217728 rather
 * than 1048576. Nothing errored. The walk ran at full speed, classified most props as
 * underivable, and printed a confident report saying a required `id: string` could not
 * come from a type. `notes/2026-07/silent-failure.md` is the general form and this is a
 * clean instance: it rendered, it was fast, and it was wrong.
 */
type Flags = { type: Record<string, number>; optional: number; call: number; value: number }

/** Every number-valued entry, and nothing else. Mirrors `stringMap` in hostConfig. */
function numberMap(raw: unknown): Record<string, number> | null {
  if (!isObject(raw)) return null
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, number] => typeof entry[1] === 'number'),
  )
}

function flagsOf(api: Api): Flags {
  const typeFlags = numberMap(api['TypeFlags'])
  const symbolFlags = numberMap(api['SymbolFlags'])
  const signatureKind = numberMap(api['SignatureKind'])
  if (typeFlags === null || symbolFlags === null || signatureKind === null) {
    throw new Error('the TypeScript API did not export TypeFlags/SymbolFlags/SignatureKind')
  }
  return {
    type: typeFlags,
    optional: symbolFlags['Optional'] ?? 0,
    call: signatureKind['Call'] ?? 0,
    // A composite mask, and 0 if this API stops exporting it — in which case the filter it
    // drives is skipped rather than rejecting every fixture there is.
    value: symbolFlags['Value'] ?? 0,
  }
}

const has = (type: TsType, flag: number | undefined): boolean =>
  flag !== undefined && (type.flags & flag) !== 0

/**
 * One prop, classified.
 *
 * The order of these tests is not arrangeable — each one is a wrong answer that was
 * measured before it was a rule:
 *
 *   - a **component-valued** prop has a call signature and is not an event handler, so
 *     it must be distinguished by its RETURN type. Stubbing one with a no-op is safe and
 *     not inert: `Chip`'s `icon` replaces its dot, so a stub silently disabled a knob.
 *   - a **single literal** is a discriminant, not a control. `loading: true` selects a
 *     branch; drawn as a toggle it both violates the type and moves nothing.
 *   - a **union** must be resolved through `getTypes()`, never sniffed off the printed
 *     name: `Variant` prints as `Variant` and is four strings.
 */
function classify(
  checker: Checker,
  F: Flags,
  type: TsType | undefined,
): { kind: string; options?: string[] } {
  if (!type) return { kind: 'hard' }
  const bare = checker.getNonNullableType(type) ?? type
  const str = checker.typeToString(bare)
  if (/ReactNode|ReactElement|JSX\.Element|^Element$/.test(str)) return { kind: 'node' }

  const calls = checker.getSignaturesOfType(bare, F.call)
  if (calls && calls.length > 0) {
    const ret = checker.getReturnTypeOfSignature(calls[0])
    const retStr = ret ? checker.typeToString(ret) : ''
    return { kind: /ReactNode|ReactElement|Element|JSX/.test(retStr) ? 'component' : 'callback' }
  }

  if (has(bare, F.type['BooleanLiteral'])) return { kind: 'const', options: [str] }
  if (has(bare, F.type['StringLiteral']) && !has(bare, F.type['Union'])) {
    return { kind: 'const', options: [str.replace(/"/g, '')] }
  }

  if (has(bare, F.type['Union'])) {
    const parts = bare.getTypes?.() ?? []
    const live = parts.filter((p) => !has(p, F.type['Undefined']) && !has(p, F.type['Null']))
    if (live.length > 0 && live.every((p) => has(p, F.type['StringLiteral']))) {
      return { kind: 'enum', options: live.map((p) => checker.typeToString(p).replace(/"/g, '')) }
    }
    if (
      live.length > 0 &&
      live.every((p) => has(p, F.type['BooleanLiteral']) || has(p, F.type['Boolean']))
    ) {
      return { kind: 'toggle' }
    }
    if (live.length === 1) return classify(checker, F, live[0])
    return { kind: 'hard' }
  }

  if (has(bare, F.type['String'])) return { kind: 'text' }
  if (has(bare, F.type['Number']) || has(bare, F.type['NumberLiteral'])) return { kind: 'number' }
  if (has(bare, F.type['Boolean'])) return { kind: 'toggle' }
  return { kind: 'hard' }
}

/* ------------------------------------------------------------------ the survey */

/* ---------------------------------------------------------------- fixtures */

/** One exported value from a `*.fixtures.ts`, with the type the checker gave it. */
type Fixture = { id: string; name: string; stem: string; type: TsType }

/**
 * Every value a fixture file exports, typed.
 *
 * **Only what the export name says**, and nothing about the file it came from: matching is
 * by assignability, so a fixture in `trak-detail/` supplies a `traks-list` component just
 * as readily. The filename is for the person organising them and reaches the panel only
 * when two files export the same name and one of them has to be told apart.
 *
 * Type-only exports are dropped rather than fed to the checker. `export type Trak` is a
 * symbol with no value behind it, and asking for its type returns something plausible
 * instead of failing — the shape of wrongness this file keeps collecting.
 */
function collectFixtures(project: Project, F: Flags, root: string, files: string[]): Fixture[] {
  const { checker, program } = project
  const out: Fixture[] = []

  for (const file of files) {
    const source = program.getSourceFile(file)
    if (source === undefined || source === null) continue
    const moduleSymbol = checker.getSymbolAtLocation(source)
    if (moduleSymbol === undefined) continue

    const rel = path.relative(root, file)
    const stem = path.basename(file).replace(/\.fixtures\.tsx?$/, '')
    for (const symbol of checker.getExportsOfModule(moduleSymbol) ?? []) {
      if (F.value !== 0 && (symbol.flags & F.value) === 0) continue
      const type = checker.getTypeOfSymbol(symbol)
      if (type === undefined) continue
      out.push({ id: `${rel}#${symbol.name}`, name: symbol.name, stem, type })
    }
  }

  return out
}

/**
 * Which fixtures fit one prop, and whether the prop wants them in an array.
 *
 * The direct test comes first and wins outright. Only if nothing fits the prop itself does
 * this unwrap an array and try the element, because a fixture that *is* the array should
 * be sent as it stands rather than wrapped in another one.
 */
function matchFixtures(
  checker: Checker,
  fixtures: Fixture[],
  propType: TsType,
): { list: boolean; hits: Fixture[] } {
  const bare = checker.getNonNullableType(propType) ?? propType

  const direct = fixtures.filter((one) => checker.isTypeAssignableTo(one.type, bare))
  if (direct.length > 0) return { list: false, hits: direct }

  if (checker.isArrayType(bare)) {
    const element = checker.getTypeArguments(bare)?.[0]
    if (element !== undefined) {
      const bareElement = checker.getNonNullableType(element) ?? element
      const hits = fixtures.filter((one) => checker.isTypeAssignableTo(one.type, bareElement))
      if (hits.length > 0) return { list: true, hits }
    }
  }

  return { list: false, hits: [] }
}

/**
 * The label each option carries — the export name, and the file only when it has to.
 *
 * Two files exporting `driving` would otherwise give a knob two options reading `driving`,
 * and silently taking the last is the answer that looks like it worked. Qualifying only on
 * collision keeps the filename out of the panel every other time.
 */
function labelFixtures(hits: Fixture[]): { label: string; fixture: Fixture }[] {
  const seen = new Map<string, number>()
  for (const one of hits) seen.set(one.name, (seen.get(one.name) ?? 0) + 1)
  return hits.map((fixture) => ({
    label: (seen.get(fixture.name) ?? 0) > 1 ? `${fixture.stem}.${fixture.name}` : fixture.name,
    fixture,
  }))
}

/**
 * A fixture that is an **element**, which is the only kind a `ReactNode` prop may take.
 *
 * Asked as a positive test rather than by ruling out primitives, and that distinction was
 * measured: `ReactNode` admits `Iterable<ReactNode>`, so a `ReadonlySet<string>` written
 * for an unrelated prop is assignable to it and turned up offered as a row of buttons. Any
 * filter that lists what to exclude will keep meeting another shape that qualifies —
 * strings, numbers, arrays of them, a `Set`, a generator.
 *
 * What earns the knob is the one thing a text field cannot express, so that is what is
 * tested for. The pattern is `classify`'s, deliberately: the question here is the same one
 * asked of a *prop* there, and two spellings of "is this an element" would drift.
 */
function isElement(checker: Checker, type: TsType): boolean {
  const bare = checker.getNonNullableType(type) ?? type
  return /ReactNode|ReactElement|JSX\.Element|^Element$/.test(checker.typeToString(bare))
}

/**
 * A matched prop, as a knob.
 *
 * An array prop opens on **all** of them, because a list component drawn with one row is a
 * picture of the wrong thing — and every fixture is still there singly, since one row is
 * exactly what you want when the question is how a row looks.
 *
 * It also offers **NONE**, and that is not the same as the ∅ square. ∅ declines to send an
 * optional prop; `NONE` sends an empty array, which is a value a required prop can take and
 * a state components routinely branch on — a row whose sub-list is empty is how that row is
 * drawn most of the time, and without this there was no way to reach it at all. The zero
 * state the rules already ask every fixture set to include.
 *
 * **Both are set upper-case, and that is the whole of what tells them apart.** Every other
 * option on the row is a name somebody exported, and these two are instructions to the
 * panel — `all` sitting in a column of `composing` and `working` reads as a third fixture
 * that happens to be called that. Nothing renders these differently, so the case is doing
 * the work, which is also why they still give way to a fixture that claims the name: two
 * options reading `ALL` would be worse than the ambiguity it was avoiding.
 */
function fixtureKnob(
  name: string,
  optional: boolean,
  list: boolean,
  hits: Fixture[],
): Knob & { type: 'fixture' } {
  const labelled = labelFixtures(hits)
  const options: Record<string, string[]> = {}
  const taken = (label: string): boolean => labelled.some((one) => one.label === label)
  const all = list && !taken('ALL')
  if (all) options['ALL'] = hits.map((one) => one.id)
  if (list && !taken('NONE')) options['NONE'] = []
  for (const one of labelled) options[one.label] = [one.fixture.id]

  return {
    name,
    type: 'fixture',
    options,
    default: all ? 'ALL' : (labelled[0]?.label ?? ''),
    optional,
    list,
    from: [...new Set(hits.map((one) => one.id.split('#')[0] ?? ''))],
  }
}

/**
 * One branch's props, sorted into knobs the panel can hold and the rest.
 *
 * Its own function because the walk above is already four deep and this is another three
 * — but also because it is the part worth reading on its own: everything the catalogue
 * knows how to do to a prop is in this switch, and every case in it was a wrong answer
 * before it was a case.
 */
function derive(
  checker: Checker,
  F: Flags,
  props: TsSymbol[],
  absent: Map<string, string>,
  fixtures: Fixture[],
): { knobs: Knob[]; fixed: Fixed[]; blockedBy: string | null } {
  const knobs: Knob[] = []
  const fixed: Fixed[] = []
  let blockedBy: string | null = null

  for (const prop of props) {
    // Inherited from node_modules, not authored here. A component spreading
    // ComponentProps<'button'> brings ~280 of these and drowns everything else.
    if (prop.declarations?.[0]?.path.includes('node_modules') === true) continue
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(prop.name)) continue

    const optional = (prop.flags & F.optional) !== 0
    const fallback = absent.get(prop.name)
    const propType = checker.getTypeOfSymbol(prop)
    const kind = classify(checker, F, propType)
    const common = {
      name: prop.name,
      optional,
      ...(fallback === undefined ? {} : { absent: fallback }),
    }

    switch (kind.kind) {
      /*
       * `ReactNode` is two props wearing one type, and the panel cannot tell them apart
       * from the type alone. A **label** — `children`, a title, a caption — is served
       * exactly right by a text field. A **slot** is not: `CardShell`'s `actions` is a row
       * of buttons, and a string typed into it draws a component the app never renders.
       *
       * So an element fixture wins where one exists, and the field is what is left. That
       * ordering is the whole rule — it costs nothing where nobody wrote a fixture, and a
       * host that has a slot can say what goes in it once and have every slot it fits
       * offer it.
       */
      case 'node': {
        /*
         * `children` keeps its field, whatever is assignable to it.
         *
         * It is not a prop like the others — it is what the component *contains*, and what
         * a component contains is prose far more often than it is controls. Offered a slot
         * fixture instead, a `Line` whose children are a sentence would have had only a
         * row of buttons to choose from and no way to type the sentence at all.
         *
         * The same carve-out `placeholder` makes, on the same grounds and stated there.
         */
        const elements =
          prop.name === 'children' ? [] : fixtures.filter((one) => isElement(checker, one.type))
        const matched =
          propType === undefined
            ? { list: false, hits: [] }
            : matchFixtures(checker, elements, propType)
        if (matched.hits.length > 0) {
          knobs.push(fixtureKnob(prop.name, optional, matched.list, matched.hits))
          break
        }
        knobs.push({
          ...common,
          type: 'text',
          default: fallback ?? placeholder(prop.name, optional),
        })
        break
      }
      case 'text':
        knobs.push({
          ...common,
          type: 'text',
          default: fallback ?? placeholder(prop.name, optional),
        })
        break
      case 'number':
        knobs.push({ ...common, type: 'number', default: Number(fallback ?? 0) })
        break
      case 'toggle':
        knobs.push({ ...common, type: 'toggle', default: fallback === 'true' })
        break
      case 'enum': {
        const options = Object.fromEntries((kind.options ?? []).map((option) => [option, option]))
        knobs.push({
          ...common,
          type: 'enum',
          options,
          default: fallback ?? kind.options?.[0] ?? '',
        })
        break
      }
      case 'callback':
        fixed.push({ name: prop.name, kind: 'callback' })
        break
      case 'component':
        fixed.push({ name: prop.name, kind: 'component', required: !optional })
        break
      case 'const':
        fixed.push({ name: prop.name, kind: 'const', value: kind.options?.[0] ?? '' })
        break
      default: {
        /*
         * The one thing a type cannot say: what a `Trak` looks like.
         *
         * So a value somebody wrote answers it, matched by assignability rather than by
         * name — and matched *here*, in the case that was previously the dead end, so a
         * fixture only ever fills a hole and never overrides something the type already
         * knew how to say.
         */
        const matched =
          propType === undefined
            ? { list: false, hits: [] }
            : matchFixtures(checker, fixtures, propType)
        if (matched.hits.length > 0) {
          knobs.push(fixtureKnob(prop.name, optional, matched.list, matched.hits))
          break
        }
        // Optional and underivable is not a blocker: the entry renders without it.
        if (!optional) blockedBy = prop.name
      }
    }
    if (blockedBy !== null) break
  }

  return { knobs, fixed, blockedBy }
}

/**
 * Every entry the included paths declare, with its knobs.
 *
 * The two filters below are not tidying and the picture is wrong without either.
 *
 * **Props declared in `node_modules` are inherited, not authored.** A component spreading
 * `ComponentProps<'button'>` gets ~280 ARIA and DOM attributes; unfiltered, 63% of every
 * prop in a real client is that noise and the panel is unusable.
 *
 * **A union props type is a component with variants, and `getPropertiesOfType` on one
 * returns only what every branch shares.** So a prop required on one branch is invisible,
 * the entry passes every check, and it throws at render — the dangerous shape, a static
 * check that is confidently wrong. Splitting the union fixes it and is also, exactly, how
 * variants arrive. Note a branch is usually an *intersection* (`Shared & { loading: true }`)
 * rather than a plain object; filtering for `Object` alone silently drops all of them.
 */
export async function survey(root: string, tsconfig: string, files: string[]): Promise<Survey> {
  const started = Date.now()
  const api = await loadChecker(root)
  const F = flagsOf(api)
  const session = new api.API({ cwd: path.dirname(tsconfig) })
  const found: Survey = { entries: [], skipped: [], fixtures: [], ms: 0 }

  try {
    const snapshot = session.updateSnapshot({ openProjects: [tsconfig] })
    const project = snapshot.getProject(tsconfig) ?? snapshot.getProjects()[0]
    if (project === undefined) throw new Error(`no TypeScript project opened for ${tsconfig}`)

    /*
     * Walked from the project rather than from the include paths — see `fixtureFiles`. A
     * file the project cannot see has no types, and a fixture with no type is inert, so
     * only the ones that actually resolved are reported as found.
     */
    const fixtures = collectFixtures(project, F, root, fixtureFiles(path.dirname(tsconfig)))
    found.fixtures = [...new Set(fixtures.map((one) => one.id.split('#')[0] ?? ''))]

    for (const file of files) surveyFile(project, F, { root, fixtures }, file, found)
  } finally {
    session.close()
  }

  found.ms = Date.now() - started
  return found
}

/** Every exported component in one file, appended to `into`. */
function surveyFile(
  project: Project,
  F: Flags,
  host: { root: string; fixtures: Fixture[] },
  file: string,
  into: Survey,
): void {
  const { checker, program } = project
  const source = program.getSourceFile(file)
  if (source === undefined || source === null) return
  const moduleSymbol = checker.getSymbolAtLocation(source)
  if (moduleSymbol === undefined) return

  const absent = absentValues(fs.readFileSync(file, 'utf8'))
  const rel = path.relative(host.root, file).replace(/\.tsx$/, '')
  const where = {
    rel,
    file: path.relative(host.root, file),
    absent,
    fixtures: host.fixtures,
  }
  for (const symbol of checker.getExportsOfModule(moduleSymbol) ?? []) {
    surveyExport(checker, F, where, symbol, into)
  }
}

type Where = {
  rel: string
  file: string
  absent: Map<string, string>
  fixtures: Fixture[]
}

/**
 * One export, if it is a component at all, as one entry.
 *
 * The component test is its return type rather than its name or its position: a function
 * whose signature returns something React can render is a component, and anything else
 * exported alongside it is not. That is why `Detail` beside a default export is found and
 * a helper called `formatTone` is not.
 *
 * **One entry, even when the props type is a union.** A `Button` whose props are
 * `AsButton | AsLink` is one component, and splitting it into two catalogue cards said
 * otherwise — a repo that reads as eighteen components in the editor listed twenty-two
 * here, with `Button · AsButton` and `Button · AsLink` sitting next to each other as if
 * they were unrelated. The union still has to be split to *derive* — see `branchesOf` —
 * but the split is then folded back up: every branch's props go on the one entry, and the
 * ones that do not belong to all of them hang off a knob naming the branch.
 */
function surveyExport(
  checker: Checker,
  F: Flags,
  where: Where,
  symbol: TsSymbol,
  into: Survey,
): void {
  const isDefault = symbol.name === 'default'
  if (!isDefault && !/^[A-Z]/.test(symbol.name)) return

  const type = checker.getTypeOfSymbol(symbol)
  if (type === undefined) return
  const signatures = checker.getSignaturesOfType(type, F.call)
  if (signatures === undefined || signatures.length === 0) return
  const returned = checker.getReturnTypeOfSignature(signatures[0])
  if (returned === undefined) return
  if (!/Element|ReactNode|JSX|null/.test(checker.typeToString(returned))) return

  const name = isDefault ? (where.rel.split('/').pop() ?? where.rel) : symbol.name
  const propsType = checker.getParameterType(signatures[0], 0)

  const id = `${where.rel}${isDefault ? '' : `#${symbol.name}`}`
  const branches = branchesOf(checker, F, propsType)
  const derived = branches.map((branch) => {
    const props = branch.type === undefined ? [] : (checker.getPropertiesOfType(branch.type) ?? [])
    const one = derive(checker, F, props, where.absent, where.fixtures)
    return {
      label: branch.label,
      any: props.length > 0,
      knobs: one.knobs,
      fixed: one.fixed,
      blockedBy: one.blockedBy,
    }
  })

  // Declares no props at all — not the same as declaring one nothing could derive, which
  // is an entry waiting on a preview rather than a page waiting on a router.
  if (derived.every((one) => !one.any)) {
    into.skipped.push({ id, why: 'takes no props — a routed page needs providers, not knobs' })
    return
  }

  into.entries.push({
    id,
    name,
    file: where.file,
    isDefault,
    branches:
      derived.length > 1
        ? derived.map((one) => ({ label: one.label, blockedBy: one.blockedBy }))
        : [],
    ...merge(derived),
  })
}

/**
 * Every branch's props, folded into one set.
 *
 * A prop in every branch is unconditional; one that is not carries `only`, and the chrome
 * gates it on the branch knob and leaves it out of what it sends. Which is the shape of
 * the type itself: `href` exists when this is a link, and the panel says so rather than
 * offering a field that is quietly discarded.
 *
 * **A name appearing in more than one branch is one knob**, because only one value can be
 * sent under it. Enum options are unioned rather than taken from the first branch — a
 * `variant` that admits more as a link should offer more as a link, and truncating it to
 * whatever the first branch happened to allow loses states with nothing to show for it.
 * `fixed` merges the other way, on name *and* value: a literal discriminator is `'button'`
 * on one branch and `'link'` on the other, and both have to survive for either to render.
 */
function merge(
  derived: {
    label: string
    any: boolean
    knobs: Knob[]
    fixed: Fixed[]
    blockedBy: string | null
  }[],
): {
  knobs: Knob[]
  fixed: Fixed[]
  blockedBy: string | null
} {
  const all = derived.length
  const knobs = new Map<string, { knob: Knob; only: string[] }>()
  const fixed = new Map<string, { one: Fixed; only: string[] }>()

  for (const branch of derived) {
    for (const knob of branch.knobs) {
      const held = knobs.get(knob.name)
      if (held === undefined) {
        knobs.set(knob.name, { knob, only: [branch.label] })
        continue
      }
      held.only.push(branch.label)
      if (held.knob.type === 'enum' && knob.type === 'enum') {
        held.knob.options = { ...knob.options, ...held.knob.options }
      }
    }
    for (const one of branch.fixed) {
      const key = JSON.stringify(one)
      const held = fixed.get(key)
      if (held === undefined) fixed.set(key, { one, only: [branch.label] })
      else held.only.push(branch.label)
    }
  }

  const scope = <T extends Only>(item: T, only: string[]): T =>
    only.length === all ? item : { ...item, only }

  return {
    knobs: [...knobs.values()].map((held) => scope(held.knob, held.only)),
    fixed: [...fixed.values()].map((held) => scope(held.one, held.only)),
    /*
     * Blocked only when every branch is. A `Button` needing an unsupplyable `to` as a link
     * still renders as a button, so the entry opens on a branch that works and the card
     * does not call for a preview it does not need.
     */
    blockedBy: derived.every((one) => one.blockedBy !== null)
      ? (derived[0]?.blockedBy ?? null)
      : null,
  }
}

/**
 * What a string knob opens on when the component's own destructuring does not say.
 *
 * **The prop's own name, not empty and not prose.** Empty is what it was, and a component
 * whose whole content is one string then drew nothing at all — an empty bubble in a stage
 * the size of the window, which reads as a broken entry rather than an unfilled one.
 *
 * Lorem would fix that and cost more than it looks: a card with `title`, `subtitle` and
 * `caption` filled with sentences gives you three pieces of text and no way to tell which
 * knob put which on screen. Its own name is the one filler that is never mistaken for real
 * copy and always answers that question.
 *
 * **Required only.** Filling an optional string is the same mistake as stubbing an optional
 * component prop, which this already refuses: a `Button` given a `kbd` grows a shortcut chip
 * that no ordinary button has, and the entry then shows a component the app never renders.
 * Optional and absent is the component's own picture, and it is the true one.
 *
 * `children` is the exception, and the only one — it is not a prop like the others, it is
 * what the component *contains*, so an empty one is not a component minus a detail but a
 * component with nothing in it. A button with no label is not a picture of a button.
 *
 * The right answer is the component's real strings, harvested from its call sites — see
 * `notes/2026-08/deriving-a-panel.md`. This is the placeholder until there is one.
 */
function placeholder(name: string, optional: boolean): string {
  if (optional && name !== 'children') return ''
  const spaced = name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/**
 * A union props type is a component with variants, and it must be split.
 *
 * `getPropertiesOfType` on a union returns only what every branch shares, so a prop
 * required on one branch is invisible: the entry passes every check and throws at render.
 * A branch is usually an *intersection* — `Shared & { loading: true }` — so filtering the
 * constituents for `Object` alone silently drops all of them and the split never happens.
 */
function branchesOf(
  checker: Checker,
  F: Flags,
  propsType: TsType | undefined,
): { suffix: string; label: string; type: TsType | undefined }[] {
  if (propsType === undefined || !has(propsType, F.type['Union'])) {
    return [{ suffix: '', label: '', type: propsType }]
  }
  const parts = (propsType.getTypes?.() ?? []).filter(
    (part) => has(part, F.type['Object']) || has(part, F.type['Intersection']),
  )
  if (parts.length < 2) return [{ suffix: '', label: '', type: propsType }]

  /*
   * Named after the branch, not numbered.
   *
   * A component with union props has one shape per branch, and the author has usually
   * named them — `AsButton | AsLink`, `Loading | Stated`. Numbering them 1 and 2 throws
   * that away and leaves a reader asking what the difference is, when the type name is
   * the answer they were going to have to go and read anyway. An anonymous branch prints
   * as its whole structure, so those keep the index.
   */
  return parts.map((part, index) => {
    const printed = checker.typeToString(part)
    const label = /^[A-Za-z_$][\w$]*$/.test(printed) ? printed : String(index + 1)
    return { suffix: `~${label}`, label, type: part }
  })
}

/**
 * The tsconfig that types the included paths.
 *
 * Walked up from the first include rather than taken from the repo root, because a
 * workspace usually types its client separately from its server and the client's is the
 * one that knows what `jsx` and `lib: DOM` mean. Getting this wrong does not fail loudly
 * — it produces a project where every component resolves and every DOM type does not.
 */
export function nearestTsconfig(root: string, include: string[]): string | null {
  let dir = path.resolve(root, include[0] ?? '.')
  for (;;) {
    const candidate = path.join(dir, 'tsconfig.json')
    if (fs.existsSync(candidate)) return candidate
    const parent = path.dirname(dir)
    if (parent === dir || !dir.startsWith(root)) return null
    dir = parent
  }
}
