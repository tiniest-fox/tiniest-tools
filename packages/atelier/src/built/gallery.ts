// # A built gallery
//
// Which rounds are built, which are waiting, and which failed: the state a built gallery's
// chrome draws, kept here and sent to every open page whole, each time it changes.
//
// A start builds only the rounds somebody is likely to open, and any other when it is opened,
// so a start costs the same however large the library is. An edit holds to that too: a round
// nobody has asked for is never rebuilt, it goes back to waiting to be opened.
//
// The work runs one build at a time, rounds the person is looking at first. A burst of
// edits is let settle before anything is rebuilt, since an agent writes a round as many
// files over minutes, and a round's last good build keeps being served while a newer one
// fails, so a round mid-edit never stops rendering.

import path from 'node:path'
import { channel, type Channel } from '@tiniestfox/kit/live'
import { messageOf } from '@tiniestfox/kit/errors'
import { nearestTsconfig } from '../lib/catalogue.ts'
import { readUserConfig } from '../lib/hostConfig.ts'
import { likelyRounds } from '../lib/activity.ts'
import { discover, hostRoot, withProof, type Round } from '../lib/paths.ts'
import { fingerprint, type Prepared } from '../lib/previews.ts'
import type { Surveys } from '../lib/surveys.ts'
import type { HostLink } from '../vite/config.ts'
import {
  catalogueEntries,
  manifestStudies,
  remoteValue,
  type ManifestStudy,
  type Remote,
} from '../vite/plugin.ts'
import { buildShared, hashOf, type Shared } from './shared.ts'
import {
  BuildFailed,
  buildUnit,
  CATALOGUE_UNIT,
  forget,
  prune,
  pruneStyles,
  type Built,
  type Failure,
  type Unit,
} from './unit.ts'

// ## The state a page draws
//
// Declared again, as `BuiltState`, in `app/built/state.ts`: the two sides cannot import
// each other. A field changed here changes there.

/**
 * One unit's builds: the last good one, the last failure since it, and whether one is due.
 *
 * With none of them it is at rest: not built, and not about to be until somebody opens it.
 */
type UnitState = {
  /** The last build that finished. Kept, and served, while a newer one fails. */
  good: { entry: string; css: string | null; at: number } | null
  /** The newest build, when it failed. Cleared by the next one that finishes. */
  failure: (Failure & { at: number }) | null
  /** A build is running now, since this moment. */
  started: number | null
  /** A build is due and waiting its turn. */
  queued: boolean
}

/** What every page of a built gallery is sent, whole, whenever any of it changes. */
export type BuiltState = {
  /** The frame's document, which every frame loads. */
  frame: string
  /**
   * What the chrome lists, as a hash: a page holding another lists the wrong studies, and
   * reloads.
   */
  manifest: string
  studies: ManifestStudy[]
  catalogue: ReturnType<typeof catalogueEntries>
  remote: Remote
  units: Record<string, UnitState>
  /** Each design's unit and the chunk its last good build drew it from. */
  designs: Record<string, { unit: string; chunk: string | null }>
  /** Units waiting, in the order they will be built. */
  queue: string[]
}

/** How long the files must be quiet before an edit is built: an agent writes in bursts. */
export const SETTLE_BUILT = 2500

// ## The gallery

/** A built gallery: its state, the stream that carries it, and what moves it on. */
export type Gallery = {
  /** Resolves once the shared code is built and the chrome can be served. */
  readonly ready: Promise<void>
  /** The state as it stands, for the chrome's document. */
  readonly state: () => BuiltState | null
  /** The stream every open page listens on. */
  readonly events: Channel<BuiltState>
  /** Resolves once the catalogue's first survey has finished, whatever it found. */
  readonly catalogued: () => Promise<void>
  /** The shared build, once `ready`. */
  readonly shared: () => Shared | null
  /** The units a page is showing, to build before the rest, and to keep current from here on. */
  readonly look: (units: readonly string[]) => void
  /** Resolves once each unit has a first build or a failure, building them first. */
  readonly settled: (units: readonly string[]) => Promise<void>
  /** Resolves once nothing is building or due. */
  readonly rested: () => Promise<void>
  /**
   * Build a round behind everything else, for its picture, without keeping it current after.
   * `afresh` builds it again whatever it has, for a cause put right that no build had read.
   */
  readonly prepare: (round: string, afresh: boolean) => Promise<Prepared>
  /** Every source file a round's builds have read, the newest failed one's among them. */
  readonly reads: (round: string) => string[]
  /** Send the state again, for a change that is not a build's: a picture taken, or retired. */
  readonly refresh: () => void
  /** Files that changed, absolute, from the server's watcher. */
  readonly changed: (files: readonly string[]) => void
  readonly close: () => void
}

/** Every round the gallery shows, the proof's included, by id. */
function roundsOf(dir: string): Map<string, Round> {
  const rounds = new Map<string, Round>()
  for (const study of withProof(dir, discover(dir))) {
    for (const round of study.rounds) rounds.set(round.id, round)
  }
  return rounds
}

/** A round's design files, as one string to tell whether its set of designs moved. */
function designSet(round: Round): string {
  return round.designs.map((design) => `${design.id}=${design.file}`).join('\n')
}

/** Where the catalogue's survey looks, so a change there resurveys: the tsconfig's folder. */
function catalogueRoot(dir: string): string | null {
  const config = readUserConfig(dir).catalogue
  if (config === null) return null
  const root = hostRoot(dir)
  const tsconfig = nearestTsconfig(root, config.include)
  return tsconfig === null ? path.resolve(root, config.include[0] ?? '.') : path.dirname(tsconfig)
}

/** A unit at rest: nothing built, nothing failed and nothing due. */
function blank(): UnitState {
  return { good: null, failure: null, started: null, queued: false }
}

/** Whether a unit is being built, or is waiting to be. */
const busy = (unit: UnitState): boolean => unit.queued || unit.started !== null

/** Whether a unit has never been built, nor is about to be. */
const resting = (unit: UnitState): boolean =>
  unit.good === null && unit.failure === null && !busy(unit)

/** The changed files that sit under the catalogue's survey, which a resurvey has to read. */
function surveyed(dir: string, touched: ReadonlySet<string>): boolean {
  const catalogue = catalogueRoot(dir)
  return (
    catalogue !== null &&
    [...touched].some(
      (file) =>
        file.startsWith(catalogue + path.sep) &&
        !file.startsWith(dir + path.sep) &&
        /\.tsx?$/.test(file) &&
        !file.split(path.sep).includes('node_modules'),
    )
  )
}

/** What a built gallery shares with the server it is served by. */
type Sources = { host: HostLink; surveys: Surveys }

/**
 * Start a built gallery over `dir`: build the shared code, then the rounds likeliest to be
 * opened, publishing each change. `watch` is handed the files each build read, so an edit to
 * any of them reaches `changed`.
 */
export function builtGallery(
  dir: string,
  from: Sources,
  log: (line: string) => void,
  watch: (files: readonly string[]) => void,
): Gallery {
  const gallery = new Builds(dir, from, log, watch)
  return {
    ready: gallery.ready,
    state: () => gallery.state(),
    events: gallery.events,
    catalogued: () => from.surveys.first,
    shared: () => gallery.shared,
    look: (keys) => gallery.look(keys),
    settled: (keys) => gallery.settled(keys),
    rested: () => gallery.rested(),
    prepare: (round, afresh) => gallery.prepare(round, afresh),
    reads: (round) => gallery.reads(round),
    refresh: () => gallery.publish(),
    changed: (files) => gallery.changed(files),
    close: () => gallery.close(),
  }
}

/** The gallery's builds: what each unit has, what is due, and the one running. */
class Builds {
  readonly events = channel<BuiltState>()
  readonly ready: Promise<void>
  shared: Shared | null = null
  private readonly units = new Map<string, UnitState>()
  /** What each unit's last good build read and wrote, and the chunk of each design. */
  private readonly builds = new Map<string, Built>()
  /**
   * What each unit's newest build had read when it failed, the failing file included: the
   * last good build's inputs cannot say, since the file at fault may be one it never read.
   */
  private readonly failedOn = new Map<string, Set<string>>()
  /**
   * The units somebody is likely to open, or has: what an edit rebuilds. A round built only
   * for its picture is not among them.
   */
  private readonly wanted = new Set<string>()
  /** What each round's folder held as its newest build began. */
  private readonly madeFrom = new Map<string, string>()
  /** The build before the last, whose files are kept for a frame still on it. */
  private readonly previous = new Map<string, Pick<Built, 'files' | 'css'>>()
  private rounds: Map<string, Round>
  private sets: Map<string, string>
  private remote: Remote = null
  private queue: string[] = []
  private running = false
  private closed = false
  /** Each caller waiting on the builds, asked again whenever the state moves. */
  private readonly waiting = new Set<() => void>()
  private readonly dir: string
  private readonly host: HostLink
  private readonly surveys: Surveys
  private readonly log: (line: string) => void
  private readonly watch: (files: readonly string[]) => void

  constructor(
    dir: string,
    { host, surveys }: Sources,
    log: (line: string) => void,
    watch: (files: readonly string[]) => void,
  ) {
    this.dir = dir
    this.host = host
    this.surveys = surveys
    this.log = log
    this.watch = watch
    this.rounds = roundsOf(dir)
    this.sets = new Map([...this.rounds].map(([id, round]) => [id, designSet(round)]))
    this.ready = this.start()
  }

  /** The shared code, then the likely rounds queued, the rest left to be opened. */
  private async start(): Promise<void> {
    this.remote = await remoteValue(this.host)
    this.shared = await buildShared(this.dir)
    for (const id of this.rounds.keys()) this.units.set(id, blank())
    const likely = likelyRounds(this.dir).map((round) => round.id)
    for (const id of likely) this.wanted.add(id)
    this.enqueue(likely, false)
    // A survey that finished before the shared code is taken here, behind the rounds.
    this.surveys.onFinished(() => this.surveyed())
    if (!this.surveys.pending()) this.surveyed()
  }

  state(): BuiltState | null {
    if (this.shared === null) return null
    const studies = manifestStudies(this.dir, { only: null, onlyDesign: null }, true)
    const catalogue = catalogueEntries(this.dir, this.surveys.found())
    const designs: BuiltState['designs'] = {}
    for (const [id, round] of this.rounds) {
      const built = this.builds.get(id)
      for (const design of round.designs) {
        designs[design.id] = { unit: id, chunk: built?.chunks[design.id] ?? null }
      }
    }
    return {
      frame: this.shared.frame,
      manifest: hashOf(JSON.stringify([studies.map(listed), catalogue])),
      studies,
      catalogue,
      remote: this.remote,
      units: Object.fromEntries(this.units),
      designs,
      queue: this.queue,
    }
  }

  publish(): void {
    const now = this.state()
    if (now !== null) this.events.publish(now)
    this.wake()
  }

  private wake(): void {
    for (const check of this.waiting) check()
  }

  /** Resolves once `holds` does, asked again whenever the state moves, or on closing. */
  private until(holds: () => boolean): Promise<void> {
    return new Promise((resolve) => {
      const check = (): void => {
        if (!this.closed && !holds()) return
        this.waiting.delete(check)
        resolve()
      }
      this.waiting.add(check)
      check()
    })
  }

  /** Put units in the queue, at its head when someone is looking at them. */
  private enqueue(keys: readonly string[], first: boolean): void {
    const fresh = keys.filter((key) => this.units.has(key))
    for (const key of fresh) {
      const unit = this.units.get(key)
      if (unit !== undefined) unit.queued = true
    }
    const rest = this.queue.filter((key) => !fresh.includes(key))
    this.queue = first ? [...fresh, ...rest] : [...rest, ...fresh]
    this.publish()
    void this.drain()
  }

  /** One waiting moves to the head, one at rest joins there; one built or building is left. */
  look(keys: readonly string[]): void {
    const due = keys.filter((key) => {
      const unit = this.units.get(key)
      if (unit === undefined) return false
      this.wanted.add(key)
      return unit.queued || resting(unit)
    })
    if (due.length > 0) this.enqueue(due, true)
  }

  /**
   * Wait for each unit's first answer: a good build or a failure, with nothing running or
   * due. A unit the gallery does not know is already as settled as it will be, except the
   * catalogue while its first survey runs, which is what makes it known.
   *
   * One already built is not thereby wanted: the frame a picture is taken from asks here too.
   */
  settled(keys: readonly string[]): Promise<void> {
    this.look(keys.filter((key) => this.units.get(key)?.good === null))
    return this.until(() => keys.every((key) => this.answered(key)))
  }

  /** Whether a unit has its first answer, with nothing under way that would change it. */
  private answered(key: string): boolean {
    if (key === CATALOGUE_UNIT && this.surveys.pending()) return false
    const unit = this.units.get(key)
    return unit === undefined || !(busy(unit) || resting(unit))
  }

  rested(): Promise<void> {
    return this.until(() => this.shared !== null && !this.running && this.queue.length === 0)
  }

  async prepare(key: string, afresh: boolean): Promise<Prepared> {
    const before = this.units.get(key)
    // A build of what the folder held before. A file the build never read, one imported for
    // its types or not at all, makes nothing stale, and yet the picture is of the folder.
    if (before !== undefined && !resting(before) && !busy(before) && !this.stands(key)) {
      this.changed([])
    }
    const unit = this.units.get(key)
    if (unit !== undefined && !busy(unit)) {
      if (afresh || !this.stands(key)) this.enqueue([key], false)
    }
    return this.prepared(key)
  }

  reads(key: string): string[] {
    return [...(this.builds.get(key)?.inputs ?? []), ...(this.failedOn.get(key) ?? [])]
  }

  /** Whether a round's newest build began from what its folder holds now. */
  private stands(key: string): boolean {
    const round = this.rounds.get(key)
    return round !== undefined && this.madeFrom.get(key) === fingerprint(round)
  }

  /** What came of a round's build, once it has one. */
  private async prepared(key: string): Promise<Prepared> {
    await this.until(() => this.answered(key))
    const unit = this.units.get(key)
    if (this.closed || unit === undefined || !this.stands(key)) return 'moved'
    return unit.failure === null ? 'ready' : 'failed'
  }

  private unitOf(key: string): Unit | null {
    if (key === CATALOGUE_UNIT) {
      const found = this.surveys.found()
      return found === null ? null : { key: CATALOGUE_UNIT, kind: 'catalogue', found }
    }
    const round = this.rounds.get(key)
    return round === undefined ? null : { key, kind: 'round', round }
  }

  /** Build what is queued, one at a time, until nothing is. */
  private async drain(): Promise<void> {
    if (this.running || this.shared === null) return
    this.running = true
    try {
      let key = this.queue[0]
      while (key !== undefined && !this.closed) {
        this.queue = this.queue.slice(1)
        const unit = this.unitOf(key)
        const status = this.units.get(key)
        if (unit !== null && status !== undefined) {
          status.queued = false
          status.started = Date.now()
          this.publish()
          // oxlint-disable-next-line eslint/no-await-in-loop -- one build at a time, on purpose
          await this.buildOne(key, unit, status, this.shared)
          status.started = null
          this.publish()
        }
        key = this.queue[0]
      }
    } finally {
      this.running = false
      this.wake()
    }
  }

  private async buildOne(key: string, unit: Unit, status: UnitState, shared: Shared) {
    const began = Date.now()
    if (unit.kind === 'round') this.madeFrom.set(key, fingerprint(unit.round))
    try {
      const done = await buildUnit(this.dir, unit, shared, this.host)
      const before = this.builds.get(key)
      this.builds.set(key, done)
      prune(this.dir, key, new Set([...done.files, ...(this.previous.get(key)?.files ?? [])]))
      this.previous.set(key, { files: before?.files ?? [], css: before?.css ?? null })
      pruneStyles(this.dir, this.styles())
      status.good = { entry: done.entry, css: done.css, at: Date.now() }
      status.failure = null
      this.failedOn.delete(key)
      this.watch(done.inputs)
      this.log(`  built ${key} in ${((Date.now() - began) / 1000).toFixed(1)}s`)
    } catch (err) {
      const failure: Failure =
        err instanceof BuildFailed
          ? err.failure
          : { file: null, line: null, message: messageOf(err), log: messageOf(err) }
      status.failure = { ...failure, at: Date.now() }
      const read = new Set(err instanceof BuildFailed ? err.inputs : [])
      if (failure.file !== null) read.add(path.resolve(hostRoot(this.dir), failure.file))
      this.failedOn.set(key, read)
      this.watch([...read])
      this.log(`  ${key} failed to build — ${failure.message}`)
    }
  }

  /** Every stylesheet a kept build names, the one before the last included. */
  private styles(): Set<string> {
    return new Set(
      [...this.builds.values(), ...this.previous.values()].flatMap((built) =>
        built.css === null ? [] : [built.css],
      ),
    )
  }

  /** A survey finished: build the catalogue it found, or drop the one that is gone. */
  private surveyed(): void {
    if (this.surveys.found() === null) {
      this.units.delete(CATALOGUE_UNIT)
      this.publish()
      return
    }
    this.wanted.add(CATALOGUE_UNIT)
    if (!this.units.has(CATALOGUE_UNIT)) this.units.set(CATALOGUE_UNIT, blank())
    this.enqueue([CATALOGUE_UNIT], false)
  }

  /**
   * A burst of changed files, and the units it makes stale: rounds whose set of designs
   * moved or that are new, every unit that read a file that changed — `atelier.ts` is
   * read by every round — and every failed unit the burst may have fixed. A round that is
   * gone is forgotten, its files with it.
   *
   * Only the stale units somebody is likely to open, or has, are built again. The study just
   * edited is one of the likely, so its newest round is built whether or not it ever was.
   */
  changed(files: readonly string[]): void {
    const now = roundsOf(this.dir)
    const stale = new Set<string>()
    for (const [id, round] of now) {
      if (this.sets.get(id) !== designSet(round)) stale.add(id)
      if (!this.units.has(id)) this.units.set(id, blank())
    }
    for (const id of this.rounds.keys()) {
      if (now.has(id)) continue
      this.units.delete(id)
      this.builds.delete(id)
      this.previous.delete(id)
      this.failedOn.delete(id)
      this.madeFrom.delete(id)
      this.wanted.delete(id)
      forget(this.dir, id)
    }
    this.rounds = now
    this.sets = new Map([...now].map(([id, round]) => [id, designSet(round)]))

    const touched = new Set(files.map((file) => path.resolve(file)))
    for (const [key, built] of this.builds) {
      if (built.inputs.some((input) => touched.has(input))) stale.add(key)
    }
    for (const key of this.failedOn.keys()) if (this.mended(key, touched)) stale.add(key)
    const config = touched.has(path.join(this.dir, 'atelier.config.json'))
    if (config) for (const key of this.units.keys()) stale.add(key)

    for (const { id } of likelyRounds(this.dir)) {
      this.wanted.add(id)
      const unit = this.units.get(id)
      if (unit !== undefined && resting(unit)) stale.add(id)
    }
    this.enqueue(
      [...stale].filter((key) => !this.rest(key)),
      false,
    )
    if (config || surveyed(this.dir, touched)) this.surveys.resurvey()
  }

  /**
   * Put a stale unit nobody wants back to rest, and say whether it was. One building or due
   * is not: its build is about to be of the new files, or has to be done again.
   */
  private rest(key: string): boolean {
    const unit = this.units.get(key)
    if (this.wanted.has(key) || unit === undefined || busy(unit)) return false
    this.units.set(key, blank())
    this.builds.delete(key)
    this.previous.delete(key)
    this.failedOn.delete(key)
    this.madeFrom.delete(key)
    return true
  }

  /**
   * Whether a burst may have fixed a unit whose newest build failed: it touched a file that
   * build read, or anything in the round's folder, where a design's new file lands before
   * anything imports it.
   */
  private mended(key: string, touched: ReadonlySet<string>): boolean {
    const read = this.failedOn.get(key)
    if (read !== undefined && [...touched].some((file) => read.has(file))) return true
    const folder = this.rounds.get(key)?.dir
    return folder !== undefined && [...touched].some((file) => file.startsWith(folder + path.sep))
  }

  close(): void {
    this.closed = true
    this.wake()
    this.events.close()
  }
}

/**
 * A study as listed, without what changes and is no reason to reload: whether a picture is
 * current, and the day of a study with no round yet, which is its newest reference's.
 */
function listed(study: ManifestStudy): unknown {
  return {
    ...study,
    created: study.rounds.length === 0 ? null : study.created,
    rounds: study.rounds.map((round) => ({
      ...round,
      designs: round.designs.map(({ preview: _preview, ...design }) => design),
    })),
  }
}
