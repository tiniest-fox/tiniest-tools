// First, deliberately: the base sheet's cross-cutting rules qualify selectors the
// component sheets define, and at equal specificity the later rule wins.
// `surface.css` ahead of it because chrome.css reads `--design-surface`.
import './surface.css'
import './chrome.css'
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import { catalogue, studies, type CatalogueEntry } from 'virtual:atelier-manifest'
import {
  controlAt,
  defaults,
  describe,
  frameOf,
  widgetFrameOf,
  minWidthOf,
  reconcile,
  specimensOf,
  writeValue,
  type Controls,
  type Meta,
  type SpecimenDeclarations as SpecimenMap,
  type Values,
} from './lib/controls'
import { resolveRound, resolveDesign, SETTLED } from './lib/refs'
import {
  decodeValues,
  loadPass,
  loadPrefs,
  loadValues,
  storePass,
  storePrefs,
  storeValues,
} from './lib/state'
import { parseMessage } from './lib/messages'
import { useElementSize } from './lib/useElementSize'
import { exported } from './lib/exported'
import type { ExportTarget } from './lib/exporting'
import { useHeld } from './lib/held'
import { fetchWorktrees, openHref, type Worktree } from './lib/worktrees'
import { CATALOGUE } from './lib/frameUrl'
import { awaitCatalogue } from './lib/surveying'
import { entryMarks, entryValues, hasWrapper } from './lib/catalogue'
import {
  CatalogueBlocked,
  CatalogueBroken,
  CatalogueDir,
  CatalogueIndex,
  titled,
  trailTo,
} from './ui/Catalogue'
import {
  NoRecord,
  RecordBar,
  RecordReferences,
  RecordRound,
  RecordRounds,
  Records,
  WithArchive,
} from './ui/Archive'
import {
  entriesOf,
  openingRound,
  REFERENCES,
  resolveRecord,
  roundRef,
  shown,
  useArchive,
  type Show,
} from './lib/archive'
import { Trail } from './ui/header/Trail'
import { Grid } from './ui/Grid'
import { Reader } from './ui/Reader'
import { Header, type Screen } from './ui/header/Header'
import { StudiesIndex } from './ui/Index'
import { ProofIndex } from './ui/Proof'
import { TabRail } from './ui/header/TabRail'
import { StepRail } from './ui/header/StepRail'
import { Toasts, useToast } from './ui/Toast'
import { Tweaks } from './ui/Tweaks'
import { Panel, type Mode, type Side } from './ui/Panel'
import { Alone, Specimens, cellHandoff, type SheetCell } from './ui/Specimens'
import { ExpandedBar } from './ui/Expanded'
import { isExpanded, settleFull, stepKey } from './lib/full'
import { DesignFrame } from './ui/DesignFrame'
import { Notes } from './ui/Notes'
import { Spine } from './ui/Spine'
import { pinLine, type Anchor, type Pinned, type PinRead } from './lib/pin'
import { fetchNotes, markAddressed, type Note } from './lib/notes'
import { isObject } from '@tiniestfox/kit/json'
import { usePhone } from './lib/usePhone'
import { Chips } from './ui/phone/Chips'
import { PhoneBar, type Place as BarPlace } from './ui/phone/PhoneBar'
import { aboveOf, catalogueLine, PhoneCatalogue, siblingsOf } from './ui/phone/PhoneCatalogue'
import { PhoneExport } from './ui/phone/PhoneExport'
import { PhoneHead, MenuRow, ViewportRow } from './ui/phone/PhoneHead'
import { PhoneLibrary } from './ui/phone/PhoneLibrary'
import { PhoneProofs } from './ui/phone/PhoneProofs'
import { PhoneRound } from './ui/phone/PhoneRound'
import { PhoneDesign, type DrawerTab } from './ui/phone/PhoneDesign'
import { startPictures, tellOpened } from './lib/pictures'
import { look, roundBuild, startBuilt, useBuilt } from './lib/built'
import { BuildMark, PhoneRoundLine, RoundLine } from './ui/Built'
import {
  placeRef,
  referenceId,
  resolvePlace,
  tallyOf,
  useInspiration,
  type Place,
} from './lib/inspiration'
import { useReferenceNotes } from './lib/referenceNotes'
import {
  InspirationGrid,
  NoReference,
  PhoneReference,
  StrandedNotes,
  ReferencePanel,
  ReferenceRail,
  ReferenceStage,
} from './ui/inspiration/Inspiration'
import { DropAnywhere } from './ui/inspiration/parts'

/** .at-stage padding (28px) plus the surface border (1px), both sides. */
const STAGE_INSET = 58

/** "1 note" or "3 notes" — what a toast says about how much just moved. */
const tally = (n: number): string => (n === 1 ? '1 note' : `${n} notes`)
const GRID_COLUMNS = 2

const VIEWPORTS = [
  { label: 'Phone', width: 390, icon: 'phone' },
  { label: 'Tablet', width: 768, icon: 'tablet' },
  { label: 'Laptop', width: 1280, icon: 'laptop' },
  { label: 'Full', width: 0, icon: 'full' },
] as const
const ZOOMS = [
  { label: 'Fit', value: 0, icon: 'fit' },
  { label: '50%', value: 0.5, icon: 'zoom' },
  { label: '75%', value: 0.75, icon: 'zoom' },
  { label: '100%', value: 1, icon: 'zoom' },
] as const

/**
 * Read once, at mount. The URL is where a session starts; every change after
 * that is written by the app itself through `history.replaceState`, so
 * re-reading it per render would only ever return what the app just wrote — and
 * a fresh `seed` object each time, which is enough to re-run an effect forever.
 */
function useUrlState() {
  return useState(() => {
    const params = new URLSearchParams(location.search)
    const seed = params.get('s')
    /*
     * Both refs are resolved to full ids here and nowhere else, which is what
     * keeps the rest of this file able to assume it is holding one. Three places
     * downstream compare against a full id — the round chain below, the focus
     * lookup, and the guard deciding whether `?s=` belongs to the design being
     * loaded — and the last of those is fifty lines away from the other two and
     * reads as unrelated. Resolving at the edge is what stops a loose `?d=` from
     * focusing the right design and silently dropping its knob values.
     */
    const round = resolveRound(params.get('p'), studies)
    return {
      /*
       * Absent → not the catalogue at all. Present and empty → its index. Present with
       * an id → that entry. Three states in one parameter, which is what keeps the
       * catalogue addressable without a second flag saying which screen you are on.
       */
      cat: params.get('cat'),
      // An archived record, named as `atelier history` names one. Settled once the archive
      // has answered, since only it knows which there are.
      record: params.get('r'),
      // The same three states, for the same reason — see `app/lib/full.ts`.
      full: params.get('full'),
      bare: params.has('bare'),
      // A round id contains its study's, so one parameter locates both.
      round,
      // Ahead of the round: a design's address never names a place in a study's inspiration.
      place: params.has('d') ? null : resolvePlace(params.get('p'), studies),
      design: resolveDesign(params.get('d'), studies, round),
      seed: seed === null ? null : decodeValues(seed),
    }
  })[0]
}

/** Every round in the library, by id, with the study it belongs to. */
const rounds = new Map(
  studies.flatMap((p) => p.rounds.map((v) => [v.id, { study: p, round: v }] as const)),
)

/**
 * The proof directory's round, or null when there is nothing in it.
 *
 * Module level, beside `rounds`, because it is derived from an import and can
 * therefore never change within a render — and because two things need it as a
 * constant: the spine's count, and the navigation onto its screen.
 *
 * `.atelier/proof/` is shaped as a study with one round so that nothing downstream
 * has to learn a fourth structure — `src/lib/paths.ts` argues that — which is why
 * this is a `.find` on a flag rather than a field of its own. The disguise is only
 * the reader's to see through, and these two lines are where this file sees through
 * it.
 */
const proofRound = studies.find((p) => p.proof)?.rounds.at(-1) ?? null
const proofDesigns = proofRound?.designs ?? []

/** The tab for a study's references, which no round's id can spell. */
const INSPIRATION = 'inspiration'

/** Every study that is one — the collection, without the proof wearing its shape. */
const realStudies = studies.filter((p) => !p.proof)
/** The studies with references, held once: the page reloads when one gains or loses its set. */
const GATHERED: ReadonlySet<string> = new Set(
  studies.filter(({ inspiration }) => inspiration).map(({ id }) => id),
)

/** A round by id, tolerating the id being absent — which is the usual case here. */
function roundOf(id: string | null | undefined) {
  if (id === null || id === undefined) return null
  return rounds.get(id) ?? null
}

/** The round a design belongs to — `?d=` names a design, not the round holding it. */
function roundHolding(designId: string | null) {
  if (designId === null) return null
  const found = [...rounds.values()].find((r) => r.round.designs.some((v) => v.id === designId))
  return found ?? null
}

/**
 * The widgets one design puts on the sheet: one per specimen, or one for itself.
 *
 * **Empty for a page**, and that is the branch focus turns on. A page is sized
 * by the viewport and belongs on the stage, where viewport and zoom mean
 * something; everything else is drawn at the width it declared, and whether
 * there is one of it or four is not a difference the screen has to know about.
 *
 * `controls` travels on each cell because the sheet hands every frame the same
 * `Values` object — one design is one manifest, so it holds every specimen's
 * knobs at once — and copying one widget's handoff out of that means knowing
 * which of them were ever this one's. See `forCell`.
 */
function cellsOf(
  design: { id: string; name: string },
  meta: Meta | undefined,
  specimens: SpecimenMap | undefined,
  controls: Controls | undefined,
): SheetCell[] {
  const about = describe(design.name, meta)
  const cells = specimensOf(meta, specimens)
  const designId = design.id
  const owned = controls ?? {}

  if (!cells) {
    const frame = widgetFrameOf(meta)
    if (frame === null) return []
    return [
      {
        designId,
        controls: owned,
        specimen: null,
        name: about.name,
        claim: about.claim,
        why: about.why,
        frame,
        drop: [],
      },
    ]
  }

  return cells.map((cell) => ({
    designId,
    controls: owned,
    specimen: cell.key,
    name: cell.name,
    claim: cell.claim,
    why: cell.why,
    frame: cell.frame,
    drop: cell.drop,
  }))
}

// Over the 100-line limit the rest of this directory holds to, and left that way
// deliberately: this is the viewer's whole state machine — which round, which
// design, which viewport, and the URL that has to agree with all three — and
// every split so far has meant handing four setters to a child that then does
// nothing else with them. Splitting it is worth doing when a piece of it becomes
// separable, not to satisfy a line count. Nothing else here is exempt.
// oxlint-disable-next-line eslint/max-lines-per-function
function App() {
  const url = useUrlState()
  const seeded = useRef(false)
  const say = useToast()
  /*
   * Below 640px the chrome is the phone shell: one header line, chips, and the panel
   * as a bottom drawer. Every piece of state below is shared by both shells, so
   * crossing the line mid-session keeps the round, the design, the knobs and the pass
   * — only what is drawn around them changes.
   */
  const phone = usePhone()
  /*
   * The phone's viewport: its own width, or the desk layout scaled to fit. Not the
   * desk's `viewport`, which is stored as a preference — choosing to look at a page
   * desk-sized on a phone must not leave the desk at that preset next time.
   */
  const [deskFit, setDeskFit] = useState(false)
  /** What the phone's export sheet is open on, by ref, and the saves made from it. */
  const [exportFor, setExportFor] = useState<string | null>(null)
  const closeExport = useCallback(() => setExportFor(null), [])
  const [saves, setSaves] = useState(0)
  const heldExport = useHeld()

  // Which study a bare visit would land in if you opened one. Not where the tool
  // starts — that is the index — only the round that is already selected when a
  // study is opened without naming one.
  const mostRecent = useMemo(() => studies.toSorted((a, b) => b.created - a.created)[0] ?? null, [])

  const initialRound =
    roundOf(url.round) ??
    roundHolding(url.design) ??
    // The newest round of it: a study you return to, you return to the front of.
    roundOf(mostRecent?.rounds.at(-1)?.id)

  const [roundId, setRoundId] = useState<string | null>(initialRound?.round.id ?? null)
  const [focusId, setFocusId] = useState<string | null>(url.design)
  /**
   * Where in a study's inspiration you are, or null outside one.
   *
   * It belongs to the study and to none of its rounds, so while it is set there is no round on
   * screen, and everything below that is about a round says nothing.
   */
  const [place, setPlace] = useState<Place | null>(url.place)
  /*
   * Where in the catalogue you are — null for "not in it at all".
   *
   * State rather than a read of `url`, which is frozen at mount: `useUrlState` is a seed
   * and every other screen is state below it. Held as one value for the same reason the
   * parameter is one — index, directory and entry are depths of the same place — and it
   * is the only screen here with real history entries under it, because it is the only
   * one you navigate *into* repeatedly rather than switch between.
   */
  const [cat, setCat] = useState<string | null>(url.cat)
  /**
   * The archived record on screen, by ref, or null. Exclusive of every study's screens, as
   * the catalogue is: what it shows is not on this machine.
   */
  const [recordRef, setRecordRef] = useState<string | null>(url.record)
  /*
   * Whether what is on screen has the window to itself — null for no, empty for the
   * whole of it, a specimen's key for that specimen alone.
   *
   * **A mode of the screens below, not one of them.** `screen` never says
   * `expanded`: a catalogue entry in focus borrowed a design's screen name once and
   * every rail keyed on it lit up for the wrong thing. This sits beside `focusId` and
   * `cat` and only changes what surrounds the canvas.
   *
   * In the URL, not in component state alone, because editing the design you are
   * looking at remounts this whole component — and a view that drops back to the
   * studio every time you save is one nobody would leave open while working.
   */
  const [full, setFull] = useState<string | null>(url.full)
  /**
   * Whether a phone is showing it expanded, where `full` alone may only be naming the
   * specimen under its chip. Nothing to a desk — see `app/lib/full.ts`.
   */
  const [bare, setBare] = useState(url.bare)
  /** How many times the chrome itself moved while expanded. See `ExpandedBar`. */
  const [nudge, setNudge] = useState(0)
  /**
   * Glyphs the panel sets beside knob names, for the entry it is showing.
   *
   * Not keyed by card like `controlsMap` is: marks are derived from the entry rather than
   * edited, so there is nothing to preserve across a switch, and the load effect below
   * replaces them wholesale whenever the entry changes.
   */
  const [marks, setMarks] = useState<Record<string, string>>({})
  /**
   * The catalogue entry that threw, if the one on screen did.
   *
   * Only knowable by rendering — which is why it is state fed by the frame rather than a
   * field on the entry like `blockedBy`. Cleared whenever the entry changes, so an old
   * failure never explains a new component.
   */
  const [catBroke, setCatBroke] = useState<{ message: string; stack?: string } | null>(null)
  /*
   * The library is the front door. A bare URL is the index, and you get anywhere
   * else by asking for it — which is also what makes the address honest: there is
   * no `up=1` saying "not in the thing the rest of the query names".
   *
   * `roundId` is still seeded from the newest study above, so opening one costs
   * no lookup; it is simply not written to the URL until you are in it.
   *
   * **An export has no front door**, and starts inside the round instead. It
   * builds a single round, so the library it would otherwise open on holds one
   * card leading to one place: a choice between studies, offered where there is
   * nothing to choose between, and a screen to click through on the way to the
   * thing the file was opened for.
   */
  const [atIndex, setAtIndex] = useState(
    exported === null && url.round === null && url.design === null && url.place === null,
  )

  const [prefs] = useState(() =>
    loadPrefs({
      viewport: 0,
      zoom: 0,
      tweaks: { side: 'right', mode: 'detached', hidden: false },
      beside: { side: 'right', mode: 'attached', hidden: false },
    }),
  )
  const [viewport, setViewport] = useState<number>(
    VIEWPORTS.some((v) => v.width === prefs.viewport) ? prefs.viewport : 0,
  )
  const [zoom, setZoom] = useState<number>(
    ZOOMS.some((z) => z.value === prefs.zoom) ? prefs.zoom : 0,
  )
  const [tweaks, setTweaks] = useState(prefs.tweaks)
  const [beside, setBeside] = useState(prefs.beside)

  const [controlsMap, setControlsMap] = useState<Record<string, Controls>>({})
  const [valuesMap, setValuesMap] = useState<Record<string, Values>>({})
  const [metaMap, setMetaMap] = useState<Record<string, Meta>>({})
  const [specimensMap, setSpecimensMap] = useState<Record<string, SpecimenMap | undefined>>({})

  const current = roundId && place === null ? (rounds.get(roundId) ?? null) : null
  const study =
    (place === null ? current?.study : studies.find(({ id }) => id === place.study)) ?? null
  const round = current?.round ?? null
  // Memoised because two effects list it: `round?.designs ?? []` is a new
  // array on every render, and either effect would then re-subscribe on each one.
  const designs = useMemo(() => round?.designs ?? [], [round])
  const [stageRef, stageSize] = useElementSize<HTMLDivElement>()

  useEffect(() => {
    storePrefs({ viewport, zoom, tweaks, beside })
  }, [viewport, zoom, tweaks, beside])

  /*
   * What each design declares, as the reader finds it out.
   *
   * The panel, the cell's name and claim, and the number of frames a design opens
   * are all read off these, so the chrome holds them before it lays anything out —
   * which is why they arrive from a document that draws nothing rather than from
   * the frames that draw. **This is not the chrome importing designs any more.**
   * It used to be, and importing a module is executing it: a design that pulls in a
   * stylesheet — or imports a live component that pulls in its own — injected that
   * stylesheet here, into the gallery's document, and the tool came up in the host
   * repo's palette. `app/lib/declare.ts` is the whole argument.
   *
   * Values are still settled here rather than sent, because they are the chrome's
   * own business: what is stored, what a `?s=` link asked for, and what the
   * manifest will still accept. The seed is applied at most once whatever order
   * the declarations arrive in, which is what `seeded` is for.
   */
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const message = parseMessage(event.data)
      if (message === null || message.type !== 'atelier:declared') return
      const { designId, controls, meta, specimens } = message
      const seed = !seeded.current && url.design === designId ? url.seed : null
      if (seed) seeded.current = true
      setControlsMap((prev) => ({ ...prev, [designId]: controls }))
      setMetaMap((prev) => ({ ...prev, [designId]: meta }))
      setSpecimensMap((prev) => ({ ...prev, [designId]: specimens }))
      /*
       * Whatever is already held outranks what this would open on: a knob the user
       * has moved is stored the moment it moves, and a re-declaration — a second
       * round read, a reader remounted — must not walk it back.
       *
       * A catalogue entry opens on what its props type implies rather than on
       * anything stored, which is `entryValues`' whole subject: optional and empty
       * means the prop is *unsent*, and that is the component's own picture.
       */
      setValuesMap((prev) =>
        prev[designId] === undefined
          ? {
              ...prev,
              [designId]: designId.startsWith(CATALOGUE)
                ? entryValues(controls)
                : reconcile(controls, seed ?? loadValues(designId)),
            }
          : prev,
      )
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [url.design, url.seed])

  /*
   * Manifest problems the frame found — a default that is not one of its own
   * options, a scope with nothing on screen to point at. Surfaced in the
   * console rather than in the chrome: these are notes to whoever is writing
   * the design, and the person looking at the gallery is usually not them.
   */
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const message = parseMessage(event.data)
      if (message === null || message.type !== 'atelier:lint') return
      const design = designs.find((v) => v.id === message.designId)
      const name = design ? describe(design.name, metaMap[design.id]).name : message.designId
      for (const issue of message.issues) console.warn(`atelier · ${name} — ${issue}`)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [designs, metaMap])

  useEffect(() => {
    const params = new URLSearchParams()
    /*
     * Built from nothing rather than from the URL, so anything not written here is
     * dropped — which is deliberate for `p` and `d` and was a silent bug for the
     * catalogue: it navigated correctly and then this erased its address a frame later,
     * so a reload or a copied link came back to the collection.
     *
     * The catalogue is exclusive. It is not inside a study, so writing `p` beside it
     * would name a round that has nothing to do with what is on screen.
     */
    if (cat !== null) {
      params.set('cat', cat)
    } else if (recordRef !== null) {
      params.set('r', recordRef)
    } else {
      // Nothing at the index, so a bare URL is where the tool starts and where it
      // returns to. Writing `p` here would put you back inside a study on reload.
      if (!atIndex && place !== null) params.set('p', placeRef(place))
      else if (!atIndex && roundId) params.set('p', roundId)
      if (!atIndex && focusId) params.set('d', focusId)
    }
    // After both branches, because both can be expanded — and written here at all
    // for the reason above: what this effect does not write, it erases.
    if (full !== null) params.set('full', full)
    if (full !== null && bare) params.set('bare', '')
    const query = params.toString()
    history.replaceState(null, '', query ? `${location.pathname}?${query}` : location.pathname)
  }, [roundId, focusId, place, atIndex, cat, recordRef, full, bare])

  const setValues = useCallback((designId: string, values: Values) => {
    setValuesMap((prev) => ({ ...prev, [designId]: values }))
    storeValues(designId, values)
  }, [])

  /*
   * A design writing to its own knob — the other end of `useTweak`.
   *
   * The one message that carries state *up*. It lands in the same slot the panel
   * writes and is stored the same way, which is the whole point: a tab clicked
   * on screen and a tab picked in the panel are one value, so the panel follows
   * the click and the handoff records what was actually on show.
   *
   * Listened for here rather than in `DesignFrame`, and so without its
   * `event.source` guard, because a design's values belong to the design rather
   * than to any one frame of it — the grid cell, the bench and the focus frame
   * all render the same knobs, and a write from any of them means the same
   * thing. The id is enough to say which design, and every frame of it gets the
   * result broadcast back.
   *
   * A design not in `controlsMap` is one this gallery has not loaded, and a path
   * naming no control is a design and a manifest that disagree — the frame
   * already refused that write and threw where it could be seen. Neither belongs
   * in localStorage, so both are dropped here.
   */
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const message = parseMessage(event.data)
      if (message === null || message.type !== 'atelier:set') return
      const controls = controlsMap[message.designId]
      if (!controls || controlAt(controls, message.path) === null) return
      const held = valuesMap[message.designId] ?? defaults(controls)
      setValues(message.designId, writeValue(held, message.path, message.value))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [controlsMap, valuesMap, setValues])

  const focusDesign = designs.find((v) => v.id === focusId) ?? null

  /*
   * The proof still has no grid — but it now has a screen, and `?p=proof/v1` is
   * its address.
   *
   * The grid half is unchanged and settled: a grid is where you choose between
   * designs in a round, and a proof has no claim and no siblings it competes with,
   * so that screen would be a wall of *no claim — add meta.claim* over things
   * nobody is choosing between. What changed is where the files are *listed*. That
   * was a band at the top of the collection, and `?p=proof/v1` fell through to it;
   * it is now `ProofIndex` on its own screen, reached from the spine, and the round
   * ref that used to name nothing names it. See `notes/2026-08/a-place-for-scratch.md`.
   */
  const inProof = study?.proof === true

  /*
   * Which of the catalogue's three screens `?cat=` names, decided by whether the value
   * matches an entry. One parameter carrying index / directory / entry keeps the
   * catalogue addressable without a second flag saying which depth you are at — the
   * same trick `?p=` plays for a round inside a study.
   */
  const catEntry = cat !== null && catalogue.some((e) => e.id === cat) ? cat : null
  /** The entry on screen, when what it is waiting on is a fixture rather than a knob. */
  const openEntry = catalogue.find((one) => one.id === catEntry) ?? null
  const blockedEntry = openEntry?.blockedBy != null ? openEntry : null
  const catDir = cat !== null && cat !== '' && catEntry === null ? cat : null
  /*
   * Stepping deeper into the catalogue, and the one navigation here that pushes.
   *
   * Everything else in this file writes the address with `replaceState`, because
   * switching between two designs of a round is not somewhere you came *from*. Going
   * from the catalogue's index into a directory into a component is, and the back button
   * is how anyone would expect to reverse it — so those get entries, and `popstate`
   * below reads them back.
   *
   * It reloaded the page instead, at first, which is what a frozen `cat` forced: the
   * only way to change a value read at mount is to mount again. That also took the back
   * button with it — every entry pointed at a document that re-derived its screen and
   * then overwrote the address on the way past.
   */
  const openCat = useCallback((id: string) => {
    history.pushState(null, '', `?cat=${encodeURIComponent(id)}`)
    setCat(id)
  }, [])

  // The trail's steps are history entries, so the browser's own back is the same gesture.
  useEffect(() => {
    // `full` with it: an entry pushed from the trail never carries one, so going
    // back from an expanded entry has to leave the mode as well as the component.
    const onPop = () => {
      const params = new URLSearchParams(location.search)
      setCat(params.get('cat'))
      setRecordRef(params.get('r'))
      setFull(params.get('full'))
      setBare(params.has('bare'))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  /*
   * The catalogue is checked first because it is not inside a study: `?cat=` names a
   * screen that has no round and no design, so letting the study logic answer first
   * would put it on a grid of whatever `?p=` still pointed at.
   */
  /*
   * One screen for both the catalogue's index and one of its entries, told apart by
   * whether `?cat=` names one.
   *
   * The first attempt reused `focus` for an entry, and every other branch keyed on that
   * name fired with the last study's data: the rounds rail, the designs rail and the
   * Study cell all appeared above a component that belongs to no study. A catalogue
   * entry in focus is not a design in focus, and borrowing the word made the chrome
   * disagree with the page under it.
   */
  /*
   * The proof's list is its own screen rather than a fall-through to the
   * collection. It sits *after* `focusDesign`, because a proof in focus is a design
   * in focus and belongs on that branch, and after `atIndex`, because a bare URL is
   * the collection whatever round is still selected underneath it.
   *
   * The last arm is the one that is not a screen anybody asks for: `roundId` naming
   * no round. It is reachable now in a way it was not before — delete the last file
   * in `.atelier/proof/` while looking at this screen and the manifest reloads
   * without the round the address names — and the alternative to falling back is a
   * blank canvas under a full set of chrome.
   */
  const screen: Screen =
    cat !== null
      ? 'catalogue'
      : recordRef !== null
        ? 'record'
        : atIndex
          ? 'index'
          : place !== null
            ? 'inspiration'
            : focusDesign
              ? 'focus'
              : inProof
                ? 'proof'
                : round
                  ? 'grid'
                  : 'index'

  /*
   * The study's references. Asked for on its rounds as well, where the tab counts them, and by
   * the same request, so stepping onto that tab has them already.
   */
  const inStudy = screen === 'grid' || screen === 'focus' || screen === 'inspiration'
  const inspiration = useInspiration(inStudy && study?.inspiration ? study.id : null, say)
  const references = screen === 'inspiration' ? inspiration.references : null
  const reference = references?.find(({ n }) => n === place?.n) ?? null
  const referenceNotes = useReferenceNotes(
    inStudy && study?.inspiration ? study.id : null,
    reference,
    inspiration,
    GATHERED,
    say,
  )
  const strandedNotes = (
    <StrandedNotes stranded={referenceNotes.stranded} onDrop={referenceNotes.drop} say={say} />
  )
  /** The reference last opened, so the set comes back to where it was left. */
  const lastOpen = useRef<number | null>(url.place?.n ?? null)

  /*
   * In a built gallery, the round on screen is built before the rest, and says how its
   * builds stand: a line under the rails, a mark on each round's tab.
   */
  const built = useBuilt()
  const shownUnit =
    screen === 'catalogue' ? 'catalogue' : screen === 'grid' || screen === 'focus' ? roundId : null
  // Asked again if it is found at rest: a server restarted under an open page knows nothing
  // of what the page had asked for.
  const atRest =
    shownUnit !== null && built !== null && roundBuild(built, shownUnit)?.state === 'resting'
  useEffect(() => {
    if (shownUnit !== null) look([shownUnit])
  }, [shownUnit, atRest])
  const openedRound = screen === 'grid' || screen === 'focus' ? roundId : null
  useEffect(() => {
    if (openedRound !== null) tellOpened(openedRound)
  }, [openedRound])
  const roundState = built === null || round === null ? null : roundBuild(built, round.id)
  const roundLine = round && (
    <RoundLine build={roundState} name={round.name} focus={screen === 'focus'} />
  )

  /*
   * A widget's frame, or null for a page. In focus it decides three things at
   * once: the frame grows to its content instead of filling the stage, and both
   * viewport and zoom stop meaning anything — a widget has no viewport to be
   * 390 wide, and scaling a thing you are inspecting at true size is the one
   * operation that makes it less useful.
   */
  /*
   * A focused design that produces several widgets is shown as several.
   *
   * There is no meaningful single-frame view of it: one frame is one width and
   * one ground, which is exactly what having specimens says this design does not
   * have. So focus lays them out the way the bench does — same cells, same
   * papers, same captions — and the only difference between the two screens is
   * that this one is a single design's set rather than a group.
   */
  /*
   * The widgets focus is showing, and the branch the whole screen turns on.
   *
   * Empty means a page, which goes to the stage — where viewport, zoom and fit
   * are the design question. Anything else is drawn at the width it declared, at
   * 1:1, and whether that is one widget or four is not a difference this screen
   * has to know about: a design with no `specimens` export is a set of one.
   *
   * These used to be two branches asking *does this export specimens*, so a
   * single widget and a set of them went down different code paths to arrive at
   * the same picture, and only one of them carried a caption.
   */
  const focusCells = useMemo((): SheetCell[] => {
    if (!focusDesign) return []
    const id = focusDesign.id
    return cellsOf(focusDesign, metaMap[id], specimensMap[id], controlsMap[id])
  }, [focusDesign, metaMap, specimensMap, controlsMap])

  /*
   * Whether what focus is drawing takes the viewport as a cap rather than a
   * size. Only ever true on the stage: `cellsOf` sends a fit there because it
   * has no declared width for the sheet to lay a track out at.
   */
  const focusFits = focusDesign ? frameOf(metaMap[focusDesign.id]) === 'fit' : false
  /*
   * The manifest is imported, so for the first frames of a design there is no
   * `meta` and nothing knows what it is. Treated as a fit rather than as a page,
   * because the two disagree about the whole screen: guessing page draws the
   * design at full stage size and then collapses it to a fraction of that once
   * the import lands, which is the flash this pair exists to remove. Guessing
   * fit draws nothing for a frame or two and then draws it once, at its size.
   */
  const focusPending = focusDesign !== null && metaMap[focusDesign.id] === undefined
  const focusMinWidth = minWidthOf(focusDesign ? metaMap[focusDesign.id] : null)

  useEffect(() => {
    if (focusMinWidth && viewport !== 0 && viewport < focusMinWidth) setViewport(0)
  }, [focusMinWidth, viewport])

  /*
   * What can take the window: a design in focus, or a catalogue entry that renders.
   *
   * Not a blocked or a broken entry — what is on screen then is an explanation, and
   * there is nothing squeezed about a paragraph. Not a grid either: you expand a
   * design you are already looking at.
   */
  const expandable =
    screen === 'focus' || (catEntry !== null && blockedEntry === null && catBroke === null)
  /** The specimens focus is showing that can be addressed alone, in sheet order. */
  const specimenKeys = useMemo(
    () => focusCells.flatMap((cell) => (cell.specimen === null ? [] : [cell.specimen])),
    [focusCells],
  )
  /*
   * The one specimen a phone shows, for a design that has them: the one `full` names,
   * or else the first. The same address as the desk's specimen alone, so widening the
   * window opens the expanded view of what the phone was showing. Falling back does
   * not write the first key into the address; only a tapped chip does.
   */
  const phoneCell =
    phone && specimenKeys.length > 0
      ? (focusCells.find((cell) => cell.specimen !== null && cell.specimen === full) ??
        focusCells[0] ??
        null)
      : null
  const phoneKey = phoneCell?.specimen ?? null

  /** What is on screen has the window, at either width. */
  const expanded =
    expandable &&
    isExpanded(full, {
      phone,
      bare,
      // Undeclared, it may yet be a sheet, so it waits rather than flash the wrong view.
      sheet: phoneKey !== null || (screen === 'focus' && focusPending),
    })
  /** The one specimen that has the window, when one does. */
  const aloneCell =
    expanded && screen === 'focus'
      ? (focusCells.find((cell) => cell.specimen !== null && cell.specimen === full) ?? null)
      : null

  /*
   * Keep `full` true of the screen, in the two ways it can stop being.
   *
   * Carried somewhere that cannot be expanded, it is dropped — leaving focus for the
   * grid, or an entry breaking under it. That is here once rather than in every
   * navigation above, which would be eight places to forget one.
   *
   * Naming a specimen that is not there, it becomes the whole sheet — but only once
   * the specimens are known. They arrive with the design's declaration, so judging
   * at mount would reject every valid key; `focusPending` is the wait. A page and a
   * catalogue entry have none, so any key on either settles to the whole at once.
   */
  useEffect(() => {
    if (full === null) {
      // Or it would expand the next specimen somebody only picked a chip for.
      setBare(false)
      return
    }
    if (!expandable) {
      setFull(null)
      return
    }
    const known = screen === 'focus' && focusPending ? null : screen === 'focus' ? specimenKeys : []
    const settled = settleFull(full, known)
    if (settled !== full) setFull(settled)
  }, [full, expandable, screen, focusPending, specimenKeys])

  /** Into the expanded view. Counts as movement, so the bar shows the way back out. */
  const expand = useCallback(
    (key: string) => {
      setFull(key)
      setBare(phone)
      setNudge((n) => n + 1)
    },
    [phone],
  )
  /** And out of it. A phone's sheet stays on the specimen it was showing. */
  const unexpand = useCallback(() => {
    if (phoneKey === null) setFull(null)
    setBare(false)
  }, [phoneKey])

  /*
   * Every way into the collection is also a way *out of the catalogue*, and each of these
   * has to say so. The two are exclusive screens sharing one header, so a cell that only
   * moved the collection's own state left `cat` set and the catalogue simply stayed up —
   * the Collection cell was inert from inside it, which is what a screen deciding itself
   * from two independent pieces of state will always do eventually.
   */
  const goIndex = useCallback(() => {
    setCat(null)
    setRecordRef(null)
    setAtIndex(true)
    setFocusId(null)
  }, [])

  const goGrid = useCallback(() => {
    setCat(null)
    setRecordRef(null)
    setAtIndex(false)
    setFocusId(null)
  }, [])

  /** To a study's references: the whole set, or one of them opened. */
  const openPlace = useCallback((to: Place) => {
    if (to.n !== null) lastOpen.current = to.n
    setCat(null)
    setRecordRef(null)
    setFocusId(null)
    setAtIndex(false)
    setPlace(to)
  }, [])

  // The index deals in studies; opening one means opening its newest round, or its references
  // while they are all it has.
  const openStudy = useCallback(
    (id: string) => {
      const found = studies.find((p) => p.id === id)
      const latest = found?.rounds.at(-1)
      if (!latest) {
        if (found?.inspiration) openPlace({ study: id, n: null })
        return
      }
      setCat(null)
      setRecordRef(null)
      setPlace(null)
      setRoundId(latest.id)
      setFocusId(null)
      setAtIndex(false)
    },
    [openPlace],
  )

  /** Into one archived record, its round named or left to open where it was last worked on. */
  const openRecord = useCallback((ref: string) => {
    setCat(null)
    setFocusId(null)
    setRecordRef(ref)
  }, [])

  /*
   * Into the proof directory, which is a round like any other as far as this file
   * is concerned — the whole point of `paths.ts` shaping it as one.
   *
   * `setAtIndex(false)` is what puts `?p=proof/v1` in the address, since the URL
   * effect writes `p` for any screen that is not the collection. That is the
   * difference between this and where the proof used to live: the band on the
   * collection had no address, so there was no way to hand someone the list.
   */
  const goProof = useCallback(() => {
    if (proofRound === null) return
    setCat(null)
    setRecordRef(null)
    setPlace(null)
    setRoundId(proofRound.id)
    setFocusId(null)
    setAtIndex(false)
  }, [])

  const openRound = useCallback((id: string) => {
    setPlace(null)
    setRoundId(id)
    setFocusId(null)
  }, [])

  const openFocus = useCallback((id: string) => {
    setCat(null)
    setRecordRef(null)
    setFocusId(id)
    setAtIndex(false)
  }, [])

  /*
   * Straight to one design in a named round, which is how a proof card opens.
   *
   * Both ids, and that is the whole point of it existing beside `openFocus`:
   * `focusDesign` is looked up in the *current* round's designs, so setting only
   * the focus id from a card in some other round leaves it unfound, and the
   * screen falls through to the grid of wherever `roundId` still pointed —
   * silently, with no error and the wrong thing on screen.
   */
  const openDesign = useCallback((intoRound: string, designId: string) => {
    setCat(null)
    setRecordRef(null)
    setPlace(null)
    setRoundId(intoRound)
    setFocusId(designId)
    setAtIndex(false)
  }, [])

  /*
   * The three keys the chrome acts on, wherever they were pressed.
   *
   * A function of the key rather than of the event, because it has two callers: this
   * document's own `keydown`, and a frame relaying one while expanded — when the
   * design is the whole window, the key lands in the design's document and never
   * reaches this one. See `atelier:expanded`.
   */
  const navigate = useCallback(
    (key: string) => {
      if (key === 'Escape') {
        // Ahead of the two below, or one press drops two levels. Out of expanded is
        // out to the screen it was entered from — one level, whether it was the
        // whole sheet or one specimen of it.
        if (expanded) {
          unexpand()
          return
        }
        if (recordRef !== null && cat === null) {
          goIndex()
          return
        }
        if (screen === 'inspiration' && place !== null && place.n !== null) {
          openPlace({ ...place, n: null })
          return
        }
        // The round is as far out as an export goes, so Escape stops there
        // rather than stranding the reader on a library of one.
        //
        // Out of a proof is out to the list of proofs. It used to be out to the
        // collection, because that is where the files were listed and there was
        // nowhere nearer to go; now there is, and Escape steps out one level the
        // way it does everywhere else. A second Escape is what reaches the
        // collection, since the branch below sees a screen that is not the index.
        if (focusId) {
          if (inProof) goProof()
          else goGrid()
        } else if (!atIndex && exported === null) goIndex()
        return
      }
      if (key === 'a' && reference !== null) {
        inspiration.approve(reference.n, reference.approved === null)
        return
      }
      if (key !== 'ArrowLeft' && key !== 'ArrowRight') return
      const by = key === 'ArrowLeft' ? -1 : 1
      // Stops at either end, unlike a round's designs: a set is gone through once, and coming
      // round to the start again would not say that it had been.
      if (screen === 'inspiration') {
        const at = references?.findIndex((one) => one === reference) ?? -1
        const next = at < 0 ? undefined : references?.[at + by]
        if (place !== null && next !== undefined) openPlace({ ...place, n: next.n })
        return
      }
      // One specimen alone steps its siblings, not the round's designs: the thing
      // beside a specimen is the next specimen.
      if (aloneCell !== null && aloneCell.specimen !== null) {
        setFull(stepKey(specimenKeys, aloneCell.specimen, by))
        setNudge((n) => n + 1)
        return
      }
      // The screen, not `focusDesign`: the last design stays held under the
      // catalogue, and an arrow there would walk a rail nobody can see.
      if (screen !== 'focus' || !focusDesign) return
      const index = designs.findIndex((v) => v.id === focusDesign.id)
      const wrapped = designs[(index + by + designs.length) % designs.length]
      if (wrapped) setFocusId(wrapped.id)
      // On a phone it may be naming the specimen just left, and the next is not expanded.
      if (!expanded) setFull(null)
      // The name in the bar just changed, and nothing else on screen says so.
      if (expanded) setNudge((n) => n + 1)
    },
    [
      expanded,
      unexpand,
      aloneCell,
      specimenKeys,
      screen,
      designs,
      focusId,
      focusDesign,
      atIndex,
      inProof,
      recordRef,
      cat,
      goGrid,
      goIndex,
      goProof,
      place,
      openPlace,
      references,
      reference,
      inspiration,
    ],
  )

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      // Select all, the browser's own back, and a key held down are none of them these.
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.repeat && event.key === 'a') return
      navigate(event.key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  // Only while expanded. In focus the chrome is a click away and a design keeps its
  // own keys, as it always has; the frames are not even told to relay.
  useEffect(() => {
    if (!expanded) return undefined
    function onMessage(event: MessageEvent) {
      const message = parseMessage(event.data)
      if (message?.type === 'atelier:key') navigate(message.key)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [expanded, navigate])

  // A menu has room to show a preset the design was never drawn for rather than
  // skipping it silently the way a cycling cell had to. It used to say why, in
  // words, which cost the list ~170px of width on two greyed-out rows.
  const viewportOptions = VIEWPORTS.map((v) => ({
    label: v.width === 0 ? 'Full width' : `${v.label} · ${v.width}`,
    value: v.width,
    icon: v.icon,
    disabled: v.width > 0 && v.width < focusMinWidth,
  }))

  // `realStudies`, so the proof is not counted as one — it is not on this screen
  // at all any more, and its own count is the badge on the spine.
  const totalDesigns = realStudies.reduce(
    (n, p) => n + p.rounds.reduce((m, v) => m + v.designs.length, 0),
    0,
  )
  const summary =
    screen === 'index'
      ? `${realStudies.length} stud${realStudies.length === 1 ? 'y' : 'ies'} · ${totalDesigns} designs`
      : screen === 'grid' && round
        ? `${designs.length} design${designs.length === 1 ? '' : 's'} · ${round.name}`
        : references !== null && place?.n === null
          ? tallyOf(references)
          : ''

  /*
   * An export with no `--tweakable` offers no panel at all.
   *
   * Not a disabled one: a row of controls that cannot move is an invitation the
   * document cannot honour, and the panel's design already settled
   * that a knob which cannot act is not drawn. The designs still open on the
   * values that were saved — `loadValues` falls back to what the export baked in
   * — so what is on screen is the state that was chosen, shown rather than
   * offered.
   */
  /*
   * A proof gets no panel at all.
   *
   * There is nothing in one for it to hold: a proof declares no `controls` — the
   * brief in `.atelier/proof/` says that if you want a knob you want a study —
   * so the panel arrives empty apart from its own explanation of why it is
   * empty. Its Save would write a `saved/*.json` into a directory whose whole
   * definition is that it gets deleted, which is a record of a decision nobody
   * made about a file that will not exist.
   */
  /**
   * A catalogue entry's panel is keyed by the same prefixed id its frame announces.
   *
   * Null while the entry is waiting on a fixture: there is nothing to derive from a prop
   * no type describes, so a panel there would be an empty pane beside a page whose whole
   * subject is what is missing.
   */
  const catCardId = catEntry === null || blockedEntry !== null ? null : CATALOGUE + catEntry

  /*
   * An entry's controls come down the same wire a design's do, and for the sharper
   * version of the same reason: an entry *is* a component out of the host's own
   * source, so the stylesheet it carries through the import graph is the one thing a
   * design could never work around. The panel still draws before, and independently
   * of, the iframe showing the thing — the reader is not the frame.
   *
   * What is left here is what the manifest already knew. Marks are derived from the
   * entry rather than from the module, so deriving them locally is both cheaper and
   * more honest than putting them on the wire — and it fixes a small stale: an entry
   * that failed to load used to leave the previous entry's marks beside it.
   */
  useEffect(() => {
    const entry = catEntry === null ? undefined : catalogue.find((one) => one.id === catEntry)
    setMarks(entry === undefined ? {} : entryMarks(entry))
    // Cleared by the entry changing, so an old failure never explains a new component.
    setCatBroke(null)
  }, [catEntry])

  /*
   * Everything the reader is asked to declare: the round on screen, plus the
   * catalogue entry if you are standing on one. One list and one document — the
   * reader tells the two apart by the `cat:` prefix, exactly as `frameUrl` does.
   *
   * Nothing on the library. A round is still chosen there — the last one open, or
   * the newest — but the library draws none of its declarations, and reading them
   * cost a whole frame document and its socket on the screen that already holds
   * the most frames.
   */
  const declaring = useMemo(
    () =>
      screen === 'index' || screen === 'record'
        ? []
        : catCardId === null
          ? designs.map((one) => one.id)
          : [...designs.map((one) => one.id), catCardId],
    [screen, designs, catCardId],
  )
  /*
   * The review pass: pin mode, the pins dropped so far, and the one being written.
   *
   * Held here rather than in `DesignFrame` because a pass is allowed to span
   * designs — you walk a round, point at three things on one and two on another,
   * and write the lot at once. `notes.md` is per round and every line names its own
   * design, so nothing about the record needs the pass to stay on one screen.
   */
  /*
   * Seeded from the sitting's own storage, so the pass survives the thing most
   * likely to destroy it: editing the design you are pinning, which re-executes
   * `main.tsx` and remounts this whole component. See `loadPass`.
   */
  const [pins, setPins] = useState<Pinned[]>(() => loadPass<Pinned>())
  const [pending, setPending] = useState<Pinned | null>(null)
  const [writing, setWriting] = useState(false)

  /*
   * The notes panel is showing, so it holds the slot.
   *
   * `.at-body` is a grid with one column and a second only when a panel asks for
   * one, so *both* panels asking is not a fight over the slot — it is a second
   * grid row, and the loser lands underneath the canvas. Which is exactly what it
   * did the first time this shipped.
   */
  /*
   * Which tab is in front — and, for Notes, whether the design is catching clicks.
   *
   * **Pin mode is not a state of its own any more.** It used to be, with its own
   * header cell, and the result was two toggles over one panel whose open states
   * could disagree: opening Notes showed two tabs, opening Tweaks showed none, and
   * shutting the thing took one click or two depending on which you had opened
   * first. There is one panel, so there is one toggle for it, and the tab you are on
   * says what the design does — which is honest, because the Notes tab *is* the
   * pinning surface and there is nothing else you would be doing on it.
   */
  const [tab, setTab] = useState<'tweaks' | 'notes'>(
    // A locked export opens on the only thing it has.
    exported !== null && !exported.tweakable ? 'notes' : 'tweaks',
  )

  /*
   * The one open state there is.
   *
   * It was two — a Pin cell with its own and a Panel cell with another — over a
   * single card, which is why opening one showed tabs and opening the other showed
   * none, and why shutting it took one click or two depending on which you had
   * reached for first.
   */
  const showPanel =
    !tweaks.hidden &&
    /*
     * Expanded is for looking: to tweak, close and tweak. Gated here rather than
     * hidden in a stylesheet, because `pinning` below is derived from this — a panel
     * that was only invisible would leave the design swallowing clicks for it.
     */
    !expanded &&
    (catCardId !== null || (screen === 'focus' && focusDesign !== null && !inProof)) &&
    /*
     * A locked export has no knobs to offer — and it still has the record.
     *
     * `tweakable` used to gate the whole panel, which was right while the panel was
     * only knobs. Now it holds the round's notes too, and those are the half of an
     * export that cannot be reconstructed from the designs: which direction was
     * liked, what was rejected, what is still outstanding. Withholding them from the
     * *read-only* version is exactly backwards, since that is the version sent to
     * someone who was not there.
     */
    (exported === null || exported.tweakable || exported.notes.length > 0)
  const focusName = focusDesign ? describe(focusDesign.name, metaMap[focusDesign.id]).name : null

  /*
   * What the Export cell acts on: the design alone in focus, the round on its
   * grid — the same thing Prompt names, because both are about what is on screen.
   *
   * Each design carries what this browser holds for it, or null for one that was
   * never moved here. The line is drawn at the stored copy rather than at
   * `valuesMap`, which holds a value for every design that has declared whether
   * or not anyone touched it: the export offers to save only what differs from
   * `saved/`, and a design nobody moved has nothing to say about that — saving it
   * would write its defaults over a decision. A round's design that has not
   * declared yet still counts through its stored copy, which is what it would
   * open on.
   *
   * Null everywhere else, the library included — so a held result cannot be read
   * or dismissed from there, and that was decided rather than missed. It is held
   * and not lost: it comes back on the next round or design opened. The
   * alternative was a lone cell in a strip that is otherwise empty on that
   * screen, offering a result with no `new export` beside it, because there is
   * nothing there to export.
   */
  const exporting = useMemo<ExportTarget | null>(() => {
    if (exported !== null || inProof || round === null) return null
    if (screen !== 'grid' && screen !== 'focus') return null
    const carried = (focusDesign ? [focusDesign] : designs).map((v) => {
      const stored = loadValues(v.id)
      return {
        id: v.id,
        slug: v.name,
        name: describe(v.name, metaMap[v.id]).name,
        values: stored === null ? null : (valuesMap[v.id] ?? stored),
      }
    })
    return focusDesign && focusName !== null
      ? {
          ref: focusDesign.id,
          alone: true,
          study: study?.title ?? '',
          short: focusName,
          title: focusName,
          sub: 'this design alone',
          designs: carried,
        }
      : {
          ref: round.id,
          alone: false,
          study: study?.title ?? '',
          short: 'Round',
          title: `Round ${round.name}`,
          sub: `${round.id} · ${designs.length} design${designs.length === 1 ? '' : 's'}`,
          designs: carried,
        }
  }, [inProof, study, round, screen, focusDesign, focusName, designs, metaMap, valuesMap])

  /*
   * The tab, narrowing as you go in: ATELIER · Atelier Icon · Classic.
   *
   * Most specific first, because a tab strip truncates from the right and the
   * left-most word is the only one guaranteed to survive. Which puts the brand
   * last, where it is the least useful thing on the line — correct, since with
   * eight atelier tabs open the brand is exactly what does not tell them apart.
   *
   * The round is deliberately absent. It is in the URL and in the rail, and
   * nearly every tab would carry the same one; the title has room for what
   * distinguishes tabs from each other, not for everything true about the page.
   *
   * Which parts apply is a question about the *screen*, not about which piece of
   * state happens to be non-null. The library holds on to the study and design
   * you last had open so that going back costs nothing, so `study` outlives the
   * screen that was showing it — read it directly and the library ends up titled
   * after a study it is not displaying.
   */
  const crumbs =
    screen === 'index'
      ? []
      : screen === 'focus'
        ? [focusName, study?.title]
        : screen === 'inspiration'
          ? [reference?.name ?? 'Inspiration', study?.title]
          : [study?.title]
  const title = [...crumbs, 'ATELIER'].filter(Boolean).join(' · ')
  useEffect(() => {
    document.title = title
  }, [title])

  /*
   * "Chrome type / Iowan Old Style" — what every confirmation names.
   *
   * A toast read from the top of the window has to say which design it is about:
   * the panel's status line could be terse because it sat under the button that
   * caused it, and this one has no such context to borrow.
   */
  const where =
    focusName === null
      ? `${study?.title ?? 'this set'} / ${reference?.name ?? round?.name ?? 'Inspiration'}`
      : `${study?.title ?? 'this set'} / ${focusName}`

  /*
   * Rounds are only worth a rail once there is more than one — a strip holding a
   * single "v1" tells you nothing you cannot read above.
   *
   * The same rail on both screens, and on both a tab means the same thing: show
   * me that round's grid. In focus that also means leaving the design you are
   * looking at, which is why the tabs say so — going up a level by clicking the
   * round you are already in is the one move here that is not reversible by
   * clicking the thing you just left.
   *
   * A study's inspiration is a tab ahead of them, since it comes before the first round and
   * every round draws on it. It is shown with one round or none, as the only way to the set.
   */
  const roundsRail =
    study && (study.rounds.length > 1 || study.inspiration) ? (
      <TabRail
        label="Rounds"
        activeId={place === null ? roundId : INSPIRATION}
        onSelect={(id) =>
          id === INSPIRATION ? openPlace({ study: study.id, n: null }) : openRound(id)
        }
        items={[
          ...(study.inspiration
            ? [
                {
                  id: INSPIRATION,
                  primary: 'Inspiration',
                  trailing: inspiration.references?.length.toString() ?? null,
                  title: 'Open the references',
                },
              ]
            : []),
          ...study.rounds.map((v) => ({
            id: v.id,
            primary: v.name,
            keyword: v.name === SETTLED,
            trailing: `${v.designs.length}`,
            title: 'Open this round',
            mark: built === null ? undefined : <BuildMark build={roundBuild(built, v.id)} />,
          })),
        ]}
      />
    ) : null

  /*
   * The same choice at phone width. Newest first there, where the row runs off the edge and
   * the round you want is nearly always the newest; the desk shows them all and keeps the
   * order they were made in. The references go last, being what is asked for least.
   */
  const phoneRounds = study && (study.rounds.length > 1 || study.inspiration) && (
    <Chips
      label="Rounds"
      tall
      chips={[
        ...study.rounds.toReversed().map((v) => ({
          id: v.id,
          name: v.name,
          count: String(v.designs.length),
          mark: built === null ? undefined : <BuildMark build={roundBuild(built, v.id)} />,
        })),
        ...(study.inspiration
          ? [
              {
                id: INSPIRATION,
                name: 'Inspiration',
                count: inspiration.references?.length.toString() ?? null,
              },
            ]
          : []),
      ]}
      on={place === null ? roundId : INSPIRATION}
      onPick={(id) =>
        id === INSPIRATION ? openPlace({ study: study.id, n: null }) : openRound(id)
      }
    />
  )

  /*
   * The archive, and this repository's studies with it: one list whichever shell draws it.
   */
  const { archive, retry } = useArchive()
  const [show, setShow] = useState<Show>('all')
  const entries = useMemo(() => entriesOf(realStudies, archive), [archive])
  // The filter is only offered while the archive can be read, so only then does it apply.
  const listed = archive.state === 'ready' ? shown(entries, show) : entries

  /*
   * The record on screen. Found again on every answer, so one that arrives late, or is still
   * held through a failure, is drawn the same.
   */
  const opened = recordRef === null ? null : resolveRecord(recordRef, archive.records)
  const record = opened?.record ?? null
  const onReferences = opened !== null && opened.round === null && opened.references
  const recordRound =
    opened === null || onReferences ? null : (opened.round ?? openingRound(opened.record))
  const recordSiblings =
    record === null ? [] : archive.records.filter((one) => one.study === record.study)
  const recordHere = record !== null && realStudies.some(({ id }) => id === record.study)
  // What the address bar holds, once a loose `?r=checkout` is known to be one record.
  const fullRef =
    opened === null
      ? recordRef
      : onReferences
        ? roundRef(opened.record, REFERENCES)
        : opened.round === null
          ? opened.record.ref
          : roundRef(opened.record, opened.round.name)
  useEffect(() => {
    setRecordRef(fullRef)
  }, [fullRef])

  /** The record's rails: its siblings, the bar about it, its rounds. */
  const recordRails = record !== null && (
    <>
      <Records
        records={recordSiblings}
        on={record.ref}
        here={recordHere}
        phone={phone}
        onHere={() => openStudy(record.study)}
        onOpen={openRecord}
      />
      <RecordBar
        key={record.ref}
        record={record}
        newer={recordSiblings.indexOf(record)}
        here={recordHere}
        onOpenLocal={() => openStudy(record.study)}
      />
      {(onReferences || recordRound !== null) && (
        <RecordRounds
          record={record}
          on={recordRound?.name ?? REFERENCES}
          phone={phone}
          onOpen={(name) => openRecord(roundRef(record, name))}
        />
      )}
    </>
  )
  const recordBody =
    record !== null && onReferences ? (
      <RecordReferences record={record} />
    ) : record !== null && recordRound !== null ? (
      <RecordRound record={record} round={recordRound} phone={phone} />
    ) : (
      <NoRecord archive={archive} name={recordRef ?? ''} onRetry={retry} />
    )

  /** The way from a study here to its records, over its rounds. */
  const atSet = screen === 'inspiration' && place?.n === null
  const studyRecords = (screen === 'grid' || atSet) && study !== null && (
    <Records
      records={entries.find(({ id }) => id === study.id)?.records ?? []}
      on={null}
      here
      phone={phone}
      onHere={goGrid}
      onOpen={openRecord}
    />
  )

  const catCard = catCardId !== null && catEntry !== null && (
    <Tweaks
      key={catCardId}
      designId={catCardId}
      title={catEntry.split('/').pop() ?? catEntry}
      subtitle={catEntry}
      subject="its props"
      opening={entryValues(controlsMap[catCardId] ?? {})}
      marks={marks}
      where={where}
      controls={controlsMap[catCardId] ?? {}}
      values={valuesMap[catCardId] ?? {}}
      onChange={(values) => setValues(catCardId, values)}
    />
  )

  const focusCard = focusDesign && (
    <Tweaks
      key={focusDesign.id}
      designId={focusDesign.id}
      title={describe(focusDesign.name, metaMap[focusDesign.id]).name}
      where={where}
      controls={controlsMap[focusDesign.id] ?? {}}
      values={valuesMap[focusDesign.id] ?? {}}
      onChange={(values) => setValues(focusDesign.id, values)}
    />
  )

  /*
   * The line you paste at an agent. It names the design you were looking at and
   * points `atelier brief` at the round holding it — deliberately the round,
   * because brief marks the named design and keeps its siblings, and the
   * siblings are usually what the question turns out to depend on.
   *
   * Undated ref: `2026-08/handoff-copy/v1`, never the directory name. Re-dating
   * a round by renaming its directory must not strand a prompt someone saved.
   */
  const promptTarget =
    screen === 'inspiration' ? (reference?.name ?? 'Inspiration') : (focusName ?? 'Round')

  /*
   * One widget's handoff, off the specimen sheet.
   *
   * The thing `pick` used to do, arriving where the ambiguity is not: `pick` had
   * to declare which scopes belonged to which candidate *and* which candidate
   * won, because the panel could not know which one you meant. On the sheet you
   * point at it.
   */
  const copyCell = useCallback(
    (cell: SheetCell, json: string) => {
      navigator.clipboard.writeText(json).then(
        () => say(`Copied handoff JSON for ${cell.name}`),
        () => say('Clipboard blocked — nothing was copied', 'error'),
      )
    },
    [say],
  )

  const onPin = useCallback(
    (designId: string, design: string, specimen: string | null, pin: PinRead | null) => {
      if (pin === null) {
        say('Nothing there to pin — the point landed outside the design', 'error')
        return
      }
      setPending({
        // Keyed off the point rather than a counter, so a re-render cannot
        // renumber the list under React and swap two pins' words.
        key: `${designId}:${specimen ?? ''}:${pin.at.x},${pin.at.y}`,
        designId,
        // Carried rather than looked up when the pass is written. A pass may span
        // designs and rounds, and a name resolved later would be resolved against
        // whichever round happened to be loaded then.
        design,
        specimen,
        pin,
        words: '',
      })
    },
    [say],
  )

  /*
   * The pins whose elements the frame could not find.
   *
   * Held rather than derived here, because only the frame can answer it — the chrome
   * has no way into the iframe — and it is the one thing about a pin that changes
   * without anybody touching the pin.
   */
  const [orphans, setOrphans] = useState<string[]>([])
  const noteOrphans = useCallback((keys: string[]) => {
    setOrphans((prev) => (prev.join() === keys.join() ? prev : keys))
  }, [])

  /** The written ones, by line index — the panel's half of the same answer. */
  const orphanLines = useMemo(
    () => orphans.filter((key) => key.startsWith('n')).map((key) => Number(key.slice(1))),
    [orphans],
  )

  /*
   * The round's record, read back.
   *
   * Re-read whenever the round changes or a pass lands, because the file has two
   * authors: an agent writing a decision with `atelier note` while the panel is open
   * is the ordinary case, not an edge one.
   */
  const [notes, setNotes] = useState<Note[]>([])
  /*
   * Never for a proof. The route resolves through `discover`, which does not return
   * the proof, so asking about one is a 500 in the console every time you open a
   * file — and it was always waste, since a proof gets no panel and there is
   * therefore nothing for the answer to fill. The refusal is right and belongs
   * where it is; asking was the mistake.
   */
  /*
   * Any design of the round names the round's file. On the desk only focus reads it;
   * the phone's round grid counts each design's open notes on its tile, so there it is
   * read on the grid too, through the round's first design.
   */
  const notesOf = focusId ?? (phone && screen === 'grid' ? (designs[0]?.id ?? null) : null)
  const reloadNotes = useCallback(() => {
    if (notesOf === null || inProof) {
      setNotes([])
      return
    }
    void fetchNotes(notesOf).then(setNotes, () => setNotes([]))
  }, [notesOf, inProof])
  useEffect(reloadNotes, [reloadNotes])

  const toggleAddressed = useCallback(
    (index: number, addressed: boolean) => {
      if (focusId === null) return
      // Moved locally first: the round trip is a file write on localhost and the tick
      // should not wait on it. A failure re-reads, which puts the truth back.
      setNotes((prev) =>
        prev.map((note) =>
          note.index === index
            ? { ...note, addressed: addressed ? { by: 'you' as const, day: '' } : null }
            : note,
        ),
      )
      void markAddressed(focusId, index, addressed).then((ok) => {
        if (!ok) reloadNotes()
      })
    },
    [focusId, reloadNotes],
  )

  /*
   * The markers to draw on one frame — the committed pins and, if it is on this
   * frame, the one still being written.
   *
   * The pending pin is drawn too, and it has to be: the mark is the only thing on
   * screen saying *this* is the spot you are typing about, and without it a pass
   * of five looks identical whichever one has the cursor in it.
   *
   * **Anchors, not points.** The chrome hands the frame the elements these pins
   * were left on and draws wherever the frame says those elements now are, so a
   * marker survives a re-render and a reflow rather than only a scroll. A pin whose
   * element is gone gets no marker at all, and `orphans` below is what says so.
   */
  const pinsFor = useCallback(
    (designId: string, specimen: string | null) => [
      /*
       * The written half, and this is where anchoring earns its keep.
       *
       * A note in `notes.md` from last week still knows which element it was left
       * on, so opening the round puts its mark back — *"where were the unaddressed
       * notes"* is the capability the whole model was for, and it is the one thing a
       * stage coordinate could never do across sessions, because the design has been
       * edited since. Addressed notes get no mark: they have stopped asking.
       */
      ...notes
        .filter(
          (note) =>
            note.addressed === null &&
            note.anchor !== null &&
            note.pinnedOn === designId &&
            note.specimen === specimen,
        )
        .map((note) => ({ key: `n${note.index}`, anchor: note.anchor as Anchor })),
      ...[...pins, ...(pending === null ? [] : [pending])]
        .filter((p) => p.designId === designId && p.specimen === specimen)
        .map((p) => ({ key: p.key, anchor: p.pin.anchor })),
    ],
    [notes, pins, pending],
  )

  /*
   * The pins whose elements the frame could not find.
   *
   * Held rather than derived, because only the frame can answer it — the chrome has
   * no way into the iframe — and it is the one thing about a pin that changes
   * without anybody touching the pin. `notes/2026-08/a-note-that-can-be-done.md`
   * calls this derived rather than set, and this is where it is derived.
   */

  // Written on every change rather than on unload: a remount gives no warning and
  // no chance to save on the way out, which is exactly the case this exists for.
  useEffect(() => {
    storePass(pins)
  }, [pins])

  /*
   * A pass with words in it does not leave quietly.
   *
   * Kept alongside `storePass` rather than replaced by it, because the two answer
   * different halves. Storage covers the silent case — a remount, a reload — by
   * bringing the pass back. This covers the case where coming back is not enough:
   * navigating away deliberately with unwritten words, where the useful thing is to
   * be asked rather than to find them again later in a tab you had moved on from.
   */
  useEffect(() => {
    if (pins.length === 0) return undefined
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pins.length])

  /*
   * The pass as lines — the clipboard's copy and the file's, built once.
   *
   * One formatter, so what you paste at an agent and what `atelier brief` reads
   * back cannot disagree. `pinLine` puts the words first and the anchor in a
   * trailing bracket for the same reason: `notes.md` is read by a person before it
   * is read by anything that parses.
   */
  const passLines = useMemo(
    () => pins.map((p) => ({ designId: p.designId, text: pinLine(p.pin, p.design, p.words) })),
    [pins],
  )

  /*
   * Everything still asking for something: the notes nobody has dealt with, and the
   * pins not written yet.
   *
   * **One definition, because there were three.** The tab badge counted notes *and*
   * pins, the handoff prompt counted notes alone, and Copy put only the pins on the
   * clipboard — so a footer could offer you "copy" and "copy prompt" side by side
   * and mean two different sets by it, under a tab badge meaning a third. Nothing
   * was wrong with any one of them; they had simply never been asked to agree.
   *
   * The pass counts as outstanding because it is: those words exist and nobody has
   * dealt with them. Addressed notes do not, which is what the state is for.
   */
  const outstandingNotes = useMemo(() => notes.filter((note) => note.addressed === null), [notes])
  const outstanding = outstandingNotes.length + pins.length

  /*
   * The whole handoff, on the clipboard, from one button.
   *
   * **This was two, and the split was arbitrary.** One copied the pending pins, the
   * other copied a sentence telling an agent to run `atelier brief` — a distinction
   * between *the content* and *a pointer at the content* that nobody asked for and
   * no label could carry. Worse, the second was a re-implementation of the Prompt
   * cell in the header, which exists to point an agent at the round you are looking
   * at. Two buttons, three counts between them, and one of them already had a home.
   *
   * So: the instruction and the items together. Self-contained enough to paste at an
   * agent with no checkout, and it still names the round for one that has it.
   *
   * Outstanding only. The addressed notes are folded away in the panel, and copying
   * what you have hidden is not copying what you can see.
   */
  const copyPass = useCallback(() => {
    const ref = round?.id ?? 'this round'
    const items = [
      ...passLines.map((line) => line.text),
      ...outstandingNotes.map((note) => note.text),
    ]
    const text = [
      `${items.length === 1 ? 'There is 1 note' : `There are ${items.length} notes`} outstanding on ${ref}.` +
        ` Address them and mark each one done as you go — \`atelier brief ${ref}\` has the round.`,
      '',
      ...items.map((line) => (line.startsWith('- ') ? line : `- ${line}`)),
    ].join('\n')
    navigator.clipboard.writeText(text).then(
      () => say(`Copied ${tally(items.length)}`),
      () => say('Clipboard blocked — nothing was copied', 'error'),
    )
  }, [passLines, outstandingNotes, round, say])

  /*
   * The pass, appended to `notes.md`.
   *
   * Each line carries its own design and the server resolves each to its own
   * round, so a pass that walked two rounds lands in two files rather than being
   * refused or flattened into whichever round happened to be open. Nothing about
   * the pass has to stay on one screen for that to be true.
   */
  const writePass = useCallback(() => {
    setWriting(true)
    void fetch('/__atelier/note', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lines: passLines }),
    })
      .then(async (res) => {
        const body: unknown = await res.json()
        if (!isObject(body) || body['ok'] !== true) {
          throw new Error(
            isObject(body) && typeof body['error'] === 'string'
              ? body['error']
              : 'the pass was not written',
          )
        }
        const count = passLines.length
        // The panel is showing the file these just joined, so it has to be re-read
        // — otherwise the pass vanishes from the top and does not reappear below.
        reloadNotes()
        setPins([])
        setPending(null)
        // Stays on the Notes tab: what you just wrote is now in the list below, and
        // being thrown out of the mode after writing would hide the result of it.
        say(`Wrote ${tally(count)} to notes.md`)
      })
      .catch((err: unknown) => say((err as Error).message, 'error'))
      .finally(() => setWriting(false))
  }, [passLines, reloadNotes, say])

  /*
   * The other checkouts, each a link to its gallery.
   *
   * Refetched on focus as well as at mount, because the list has a second author:
   * a gallery can be started or stopped in a terminal, and a worktree added or
   * removed, while this page sits there. Coming back to the tab is the cheapest
   * honest moment to ask again.
   *
   * Staleness here is cosmetic by construction. It only changes the word on the
   * row — every row links to this server's `open` route, which re-probes before
   * it starts anything, so a row that says "start" over a gallery someone has
   * since brought up attaches to that one. Nothing here waits on the boot: the
   * link opens a new tab and the redirect lands there.
   */
  const [worktrees, setWorktrees] = useState<Worktree[]>([])

  useEffect(() => {
    let live = true
    const refresh = (): void => {
      void fetchWorktrees().then((found) => {
        if (live) setWorktrees(found)
      })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      live = false
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const here = worktrees.find((wt) => wt.current)

  const worktreeOptions = worktrees.map((wt) => ({
    label: wt.branch,
    value: wt.root,
    // The current checkout is a plain row: there is nowhere for it to go.
    href: wt.current ? undefined : openHref(wt.root),
    // What the row would do, not what it is: the interesting difference between
    // two checkouts here is whether the new tab lands at once or waits for a boot.
    note: wt.current ? undefined : wt.url ? 'live' : 'start',
    /*
     * What is waiting there, and half the reason the row exists: `switchable`
     * keeps a checkout that holds proofs even when its rounds are all main's, so
     * without this a row could be on the list for a cause nothing on screen names.
     * Drawn for the current checkout too — the spine's own badge says the same
     * number, and suppressing it here would make the one row you can compare
     * against the odd one out.
     */
    tag:
      wt.proofs > 0
        ? {
            icon: 'file' as const,
            text: String(wt.proofs),
            title: `${wt.proofs} file${wt.proofs === 1 ? '' : 's'} in .atelier/proof/`,
          }
        : undefined,
  }))

  const copyLine = (line: string) => {
    navigator.clipboard.writeText(line).then(
      () => say(`Copied handoff prompt for ${where}`),
      () => say('Clipboard blocked — nothing was copied', 'error'),
    )
  }

  const copyPrompt = () => {
    if (screen === 'inspiration' && place !== null) {
      const read = `Run \`atelier inspiration read ${place.study}\` to see it.`
      copyLine(
        reference === null
          ? `Let's work on the inspiration for ${place.study}. ${read}`
          : `Let's talk about reference ${reference.n} (${reference.name}) in the inspiration for ${place.study}. ${read}`,
      )
      return
    }
    // Named `ref` rather than `round`: the round itself is already in scope, and
    // this is the string a CLI ref would be written as.
    const ref = roundId ?? round?.id ?? null
    if (ref === null) {
      say('Nothing on screen to reference yet', 'error')
      return
    }
    /*
     * A proof gets a different line, because `atelier brief` cannot resolve one
     * and handing over a command that errors is worse than handing over nothing.
     * `brief` reports claims, knobs, saves and notes — a proof has none of them
     * by definition, which is why it is not in the set `brief` searches. What is
     * worth saying about a proof is where the file is and how to look at it.
     *
     * The directory line is a fallback rather than a live path: the Prompt cell is
     * drawn on a grid and in focus, and a proof has no grid, so the only way to
     * reach this function from inside one is with a design focused. It is kept
     * because it is the right answer for the state, not because something calls it.
     */
    const line = inProof
      ? focusDesign
        ? `Look at \`.atelier/proof/${focusDesign.name}.tsx\` — \`atelier read proof/${focusDesign.name}\`.`
        : `Look at what is in \`.atelier/proof/\` — \`atelier proof\` lists it.`
      : focusDesign
        ? `Let's work on ${ref} (${promptTarget}). Run \`atelier brief ${focusDesign.id}\` to get up to speed.`
        : `Let's work on ${ref}. Run \`atelier brief ${ref}\` to get up to speed.`
    copyLine(line)
  }

  /*
   * The stage's arithmetic, and all of it is about a *page* — the sheet does
   * none of this. A widget is drawn at the width it declared, at 1:1, and grows
   * to its own height, because the whole reason to declare a width is that it is
   * the width the design is for, and fitting that to a window would be the
   * harness overruling it. These three lines used to carry a branch each for
   * that case; now the branch is one screen up.
   */
  /*
   * Expanded, the stage keeps no margin and no border, so there is nothing to take
   * off: the page gets the window. Viewport and zoom still apply as they were left —
   * there is no control for either while expanded, and closing returns to the same
   * picture.
   */
  const inset = expanded ? 0 : STAGE_INSET
  const stageWidth = Math.max(320, stageSize.width - inset)
  const stageHeight = Math.max(320, (stageSize.height || 800) - inset)
  const frameWidth = viewport === 0 ? Math.floor(stageWidth) : viewport
  const fitScale = stageSize.width ? Math.min(1, stageWidth / frameWidth) : 1
  const scale = zoom === 0 ? fitScale : zoom
  const frameHeight = Math.max(400, Math.floor(stageHeight / scale))

  /*
   * The design catches clicks when you are on the Notes tab and can see it.
   *
   * Both halves matter: a shut panel has no field to type into, so a design
   * swallowing clicks for it would be taking them for nothing.
   */
  const pinning = showPanel && tab === 'notes' && screen === 'focus'

  /*
   * The two tabs' contents. Neither carries a shell any more — `Panel` owns where
   * the card sits and how it docks, so a tab is only what goes inside it.
   */
  const notesCard = (
    <Notes
      notes={notes}
      pending={pins.map((one) => ({ key: one.key, words: one.words, pin: one.pin }))}
      draft={pending?.pin ?? null}
      orphans={orphanLines}
      busy={writing}
      round={round?.id ?? null}
      onCommit={(words) => {
        if (pending === null) return
        setPins((prev) => [...prev, { ...pending, words }])
        setPending(null)
      }}
      onDiscard={() => setPending(null)}
      onDrop={(key) => setPins((prev) => prev.filter((p) => p.key !== key))}
      onToggle={toggleAddressed}
      onCopy={copyPass}
      onWrite={writePass}
    />
  )

  /*
   * One card, whichever tab is on.
   *
   * Nothing suppresses the knobs any more. They were evicted while pinning — first
   * as a guard against two panels wanting one grid column, then as a design
   * decision that guard was wearing. Both are gone: the knobs are a tab away, which
   * matters exactly when a pin says there is already a control for the thing you
   * were about to describe in prose.
   */
  const panel = showPanel && (
    <Panel
      side={tweaks.side}
      mode={tweaks.mode}
      active={tab}
      /*
       * Always both, wherever both exist. A tab that appears only once you have
       * opened it from somewhere else is not a tab — it is a second window wearing
       * one, and it was what made shutting this take one click or two. A catalogue
       * entry has props and no round to hold notes, so it gets one tab and, by
       * `Panel`'s own rule, no strip at all.
       */
      tabs={[
        // No knobs in a locked export, so no tab claiming there are.
        ...(exported === null || exported.tweakable
          ? [{ id: 'tweaks', label: catCardId === null ? 'Tweaks' : 'Props' }]
          : []),
        ...(catCardId === null && round !== null
          ? [{ id: 'notes', label: 'Notes', count: outstanding }]
          : []),
      ]}
      onTab={(id) => setTab(id === 'notes' ? 'notes' : 'tweaks')}
      onDock={(dock: { side: Side; mode: Mode }) => setTweaks((prev) => ({ ...prev, ...dock }))}
      /* One thing to close, and it does one thing. Pinning stops with it, because
         `pinning` is derived from the panel being open on the Notes tab. */
      onClose={() => {
        setPending(null)
        setTweaks((prev) => ({ ...prev, hidden: true }))
      }}
    >
      {tab === 'notes' ? notesCard : catCard || focusCard}
    </Panel>
  )

  /** What is beside the canvas, and where: a design's panel, or an opened reference's notes. */
  const card = reference === null ? tweaks : beside
  const cardShown =
    reference === null || place === null
      ? panel
      : !beside.hidden && (
          <ReferencePanel
            reference={reference}
            notes={referenceNotes}
            home={referenceId(place.study, reference.n)}
            card={beside}
            onCard={(next) => setBeside((prev) => ({ ...prev, ...next }))}
          />
        )

  /*
   * The design in the phone's room. A page is drawn at the phone's width, or at the
   * desk's and scaled to fit, and never narrower than its declared floor — a phone
   * cannot honour a floor by disabling a preset the way the desk menu does, so it
   * scales instead. A single widget is drawn at the width it declared, shrunk only if
   * the phone is narrower. A specimen sheet shows one specimen at a time, `phoneCell`.
   */
  const phoneStage = (
    design: { id: string; name: string },
    room: { width: number; height: number },
    catching: boolean,
  ) => {
    const values = valuesMap[design.id] ?? {}
    const pinned = (pin: PinRead | null) => onPin(design.id, focusName ?? design.name, null, pin)
    if (phoneCell !== null) {
      const cell = phoneCell
      return (
        <div className="at-phone__specimen">
          {/* The desk caption's name and json, and its claim. A proof has no caption
              there either; see `Specimens`. Nor has a specimen expanded. */}
          {!inProof && !expanded && (
            <div className="at-phone__caption">
              <div className="at-phone__ident">
                <b>{cell.name}</b>
                <button
                  type="button"
                  className="at-phone__take"
                  aria-label={`Copy the handoff JSON for ${cell.name}`}
                  onClick={() => copyCell(cell, cellHandoff(cell, values))}
                >
                  json
                </button>
              </div>
              {cell.claim && <p>{cell.claim}</p>}
            </div>
          )}
          {/*
           * Never scaled: a specimen is there to be seen at the size it will be, so one
           * wider or taller than the phone scrolls here instead. Not centred with flex,
           * which pushes an overflowing child's left edge out of reach of the scroll.
           */}
          <div
            className="at-phone__specimenBody"
            style={cell.frame.ground ? { background: cell.frame.ground } : undefined}
          >
            <div
              className="at-phone__specimenPaper"
              style={{ width: cell.frame.width, padding: cell.frame.pad }}
            >
              <DesignFrame
                key={`${cell.designId}:${cell.specimen ?? ''}`}
                designId={cell.designId}
                specimen={cell.specimen}
                values={values}
                expanded={expanded}
                width={cell.frame.width}
                height={1}
                grows
                label={cell.name}
                pinning={catching}
                pins={expanded ? undefined : pinsFor(cell.designId, cell.specimen)}
                onOrphans={noteOrphans}
                onPin={(pin) => onPin(cell.designId, focusName ?? design.name, cell.specimen, pin)}
              />
            </div>
          </div>
        </div>
      )
    }
    const widget = focusCells[0]
    if (widget !== undefined) {
      const margin = 16
      return (
        <div
          className="at-phone__widget"
          style={widget.frame.ground ? { background: widget.frame.ground } : undefined}
        >
          <DesignFrame
            designId={design.id}
            values={values}
            expanded={expanded}
            width={widget.frame.width}
            height={1}
            scale={Math.min(1, (room.width - margin * 2) / widget.frame.width)}
            grows
            label={widget.name}
            pinning={catching}
            pins={expanded ? undefined : pinsFor(design.id, null)}
            onOrphans={noteOrphans}
            onPin={pinned}
          />
        </div>
      )
    }
    const wide = Math.max(focusMinWidth, deskFit ? 1280 : room.width)
    const shrink = room.width / wide
    return (
      <DesignFrame
        designId={design.id}
        values={values}
        expanded={expanded}
        width={wide}
        height={Math.floor(room.height / shrink)}
        scale={shrink}
        grows={focusFits || focusPending}
        fits={focusFits || focusPending}
        pinning={catching}
        pins={expanded ? undefined : pinsFor(design.id, null)}
        onOrphans={noteOrphans}
        onPin={pinned}
      />
    )
  }

  /*
   * The drawer's tabs. About is the phone's own — on the desk the reasoning sits on
   * the grid cell, which a phone's tile has no room for. Tweaks and Notes are the
   * desk panel's own contents, under the same rules for when each exists.
   */
  const phoneTabs = (design: { id: string; name: string; basename: string }) => {
    const about = describe(design.name, metaMap[design.id])
    const tabs: Array<{ id: DrawerTab; label: string; count?: number; body: ReactNode }> = [
      {
        id: 'about',
        label: 'About',
        body: (
          <div className="at-phone__about">
            <p>
              {about.why ??
                (inProof
                  ? 'A throwaway look at a component the source tree already has.'
                  : 'No reasoning yet.')}
            </p>
            <code>{design.basename}</code>
          </div>
        ),
      },
    ]
    if (!inProof && (exported === null || exported.tweakable)) {
      tabs.push({
        id: 'tweaks',
        label: 'Tweaks',
        body: (
          <Tweaks
            key={design.id}
            designId={design.id}
            title={about.name}
            where={where}
            controls={controlsMap[design.id] ?? {}}
            values={valuesMap[design.id] ?? {}}
            onChange={(values) => setValues(design.id, values)}
            touch
          />
        ),
      })
    }
    if (!inProof && round !== null) {
      tabs.push({
        id: 'notes',
        label: 'Notes',
        count: outstanding,
        body: (
          <Notes
            notes={notes}
            pending={pins.map((one) => ({ key: one.key, words: one.words, pin: one.pin }))}
            // The line is asked for at the foot of the design, where the pin landed.
            draft={null}
            orphans={orphanLines}
            busy={writing}
            round={round.id}
            onCommit={() => undefined}
            onDiscard={() => setPending(null)}
            onDrop={(key) => setPins((prev) => prev.filter((p) => p.key !== key))}
            onToggle={toggleAddressed}
            onCopy={copyPass}
            onWrite={writePass}
          />
        ),
      })
    }
    return tabs
  }

  /** A study's set, or that the one of it asked for has gone. */
  const setBody = (at: Place) =>
    at.n === null ? (
      <>
        <InspirationGrid
          key={at.study}
          set={inspiration}
          phone={phone}
          last={lastOpen.current}
          counts={referenceNotes.counts}
          onOpen={(n) => openPlace({ ...at, n })}
        />
        <DropAnywhere onAdd={(files) => void inspiration.add(files)} />
      </>
    ) : (
      <NoReference set={inspiration} n={at.n} onSet={() => openPlace({ ...at, n: null })} />
    )

  /*
   * A component in the phone's room: at its own size, centred, as a widget is. Waiting on a
   * value, or having thrown, it is the desk's explanation instead, with the frame of one
   * that threw kept under it so a changed prop can bring it back.
   */
  const phoneComponent = (id: string, room: { width: number; height: number }) => (
    <>
      {blockedEntry !== null && <CatalogueBlocked entry={blockedEntry} />}
      {openEntry !== null && blockedEntry === null && catBroke !== null && (
        <CatalogueBroken
          entry={openEntry}
          message={catBroke.message}
          wrapped={hasWrapper}
          {...(catBroke.stack === undefined ? {} : { stack: catBroke.stack })}
        />
      )}
      {blockedEntry === null && (
        <div
          className="at-phone__widget"
          style={catBroke === null ? undefined : { display: 'none' }}
        >
          <DesignFrame
            designId={CATALOGUE + id}
            values={valuesMap[CATALOGUE + id] ?? {}}
            expanded={expanded}
            // The widget's own margin, both sides.
            width={room.width - 32}
            height={room.height}
            grows
            fits
            label={id}
            onError={(message, fatal, stack) =>
              setCatBroke(fatal ? { message, ...(stack === undefined ? {} : { stack }) } : null)
            }
          />
        </div>
      )}
    </>
  )

  /** A component's drawer: what it is, and its props while there are any to turn. */
  const componentTabs = (entry: CatalogueEntry) => {
    const id = CATALOGUE + entry.id
    const tabs: Array<{ id: DrawerTab; label: string; body: ReactNode }> = [
      {
        id: 'about',
        label: 'About',
        body: (
          <div className="at-phone__about">
            <p>Drawn from the source, with its props read from their types.</p>
            <code>{entry.file}</code>
          </div>
        ),
      },
    ]
    if (entry.blockedBy === null) {
      tabs.push({
        id: 'tweaks',
        label: 'Props',
        body: (
          <Tweaks
            key={id}
            designId={id}
            title={entry.name}
            subject="its props"
            opening={entryValues(controlsMap[id] ?? {})}
            marks={marks}
            where={where}
            controls={controlsMap[id] ?? {}}
            values={valuesMap[id] ?? {}}
            onChange={(values) => setValues(id, values)}
            touch
          />
        ),
      })
    }
    return tabs
  }

  /*
   * Where the phone's bar goes, and so which screens have it: the ones that list something.
   * An archived study is one, being a level below the library with nothing opened. Null on
   * anything open, and in an export, which holds one round and has nowhere else.
   */
  const barAt: BarPlace['id'] | null =
    exported !== null ||
    screen === 'focus' ||
    catEntry !== null ||
    (place !== null && place.n !== null && screen === 'inspiration')
      ? null
      : screen === 'catalogue'
        ? 'components'
        : screen === 'proof'
          ? 'proofs'
          : 'studies'
  const barPlaces: BarPlace[] = [
    { id: 'studies', name: 'Studies', icon: 'home', onGo: goIndex },
    ...(proofDesigns.length > 0
      ? [
          {
            id: 'proofs' as const,
            name: 'Proofs',
            icon: 'file' as const,
            count: proofDesigns.length,
            onGo: goProof,
          },
        ]
      : []),
    ...(catalogue.length > 0
      ? [
          {
            id: 'components' as const,
            name: 'Components',
            icon: 'blocks' as const,
            onGo: () => openCat(''),
          },
        ]
      : []),
  ]

  /** Another design under the same drawer, which opens on its own first specimen. */
  const phonePick = (id: string) => {
    setFull(null)
    openFocus(id)
  }

  const expandRow = expandable && (
    <MenuRow
      icon="expand"
      label="Expand"
      note="fills the screen"
      onClick={() => expand(phoneKey ?? '')}
    />
  )
  const exportRow = exporting !== null && (
    <MenuRow
      icon="outside"
      label="Export"
      note={
        heldExport === null
          ? undefined
          : { waiting: 'exporting…', done: 'ready', failed: 'failed' }[heldExport.at]
      }
      onClick={() => setExportFor(exporting.ref)}
    />
  )

  /*
   * The phone shell. Drawn from the same state as the desk below it, so this is only
   * a different arrangement of the same screens. What the desk has and this leaves
   * out is left out on purpose: zoom, and a specimen sheet laid out whole, which shows
   * one specimen at a time here. The spine is the bar along the bottom.
   */
  if (phone) {
    return (
      <div className="at-phone">
        {screen === 'index' && (
          <>
            <PhoneHead
              title="Studies"
              // Which checkout this is, once there is another to mistake it for.
              sub={[
                `${realStudies.length} stud${realStudies.length === 1 ? 'y' : 'ies'}`,
                ...(worktrees.length > 1 && here !== undefined ? [here.branch] : []),
              ].join(' · ')}
              onBack={null}
              more={null}
            />
            <main className="at-phone__main">
              <WithArchive
                archive={archive}
                entries={entries}
                show={show}
                onShow={setShow}
                onRetry={retry}
              >
                <PhoneLibrary
                  entries={listed}
                  archive={archive}
                  onOpen={openStudy}
                  onRecord={openRecord}
                />
              </WithArchive>
            </main>
          </>
        )}

        {screen === 'record' && (
          <>
            <PhoneHead
              title={record?.title ?? 'Archived study'}
              onBack={goIndex}
              back="the library"
              more={null}
            />
            <main className="at-phone__main">
              {recordRails}
              {recordBody}
            </main>
          </>
        )}

        {screen === 'grid' && round && (
          <>
            <PhoneHead
              title={study?.title ?? round.id}
              sub={summary}
              // An export opens on its round and has no library above it.
              onBack={exported === null ? goIndex : null}
              back="the library"
              more={
                <>
                  {exportRow}
                  <MenuRow icon="copy" label="Copy prompt" onClick={copyPrompt} />
                </>
              }
            />
            {studyRecords}
            {phoneRounds}
            <PhoneRoundLine build={roundState} name={round.name} />
            <main className="at-phone__main">
              <PhoneRound
                designs={designs}
                metaMap={metaMap}
                notes={notes}
                saves={saves}
                onOpen={openFocus}
              />
            </main>
          </>
        )}

        {screen === 'focus' && focusDesign && (
          <>
            {!expanded && (
              <PhoneHead
                title={focusName ?? focusDesign.name}
                sub={inProof ? 'Proof' : [study?.title, round?.name].filter(Boolean).join(' · ')}
                onBack={inProof ? goProof : goGrid}
                back={inProof ? 'the proofs' : 'the round'}
                more={
                  <>
                    {/* Only a page has a viewport; a widget is drawn at the width it declared. */}
                    {focusCells.length === 0 && !focusFits && (
                      <ViewportRow desk={deskFit} onDesk={setDeskFit} />
                    )}
                    {expandRow}
                    {exportRow}
                    <MenuRow icon="copy" label="Copy prompt" onClick={copyPrompt} />
                  </>
                }
              />
            )}
            {round && !expanded && <PhoneRoundLine build={roundState} name={round.name} />}
            <PhoneDesign
              designs={designs.map((v) => {
                const about = describe(v.name, metaMap[v.id])
                const claim = inProof ? `proof/${v.name}` : (about.claim ?? '')
                return { id: v.id, name: about.name, claim }
              })}
              noun={inProof ? 'proof' : 'design'}
              chips={!inProof}
              bare={expanded}
              on={focusDesign.id}
              onPick={phonePick}
              stage={(room, catching) => phoneStage(focusDesign, room, catching)}
              tabs={phoneTabs(focusDesign)}
              specimens={
                phoneKey === null
                  ? null
                  : {
                      chips: focusCells.flatMap((cell) =>
                        cell.specimen === null ? [] : [{ id: cell.specimen, name: cell.name }],
                      ),
                      on: phoneKey,
                      onPick: setFull,
                    }
              }
              pin={
                inProof || round === null
                  ? null
                  : {
                      landed: pending !== null,
                      onCommit: (words) => {
                        if (pending === null) return
                        setPins((prev) => [...prev, { ...pending, words }])
                        setPending(null)
                      },
                      onDiscard: () => setPending(null),
                    }
              }
            />
          </>
        )}

        {screen === 'inspiration' && place !== null && (
          <>
            <PhoneHead
              title={place.n === null ? (study?.title ?? 'Inspiration') : 'Inspiration'}
              sub={references === null ? '' : tallyOf(references)}
              onBack={place.n === null ? goIndex : () => openPlace({ ...place, n: null })}
              back={place.n === null ? 'the library' : 'the references'}
              more={<MenuRow icon="copy" label="Copy prompt" onClick={copyPrompt} />}
            />
            {place.n === null && (
              <>
                {studyRecords}
                {phoneRounds}
              </>
            )}
            {reference !== null && references !== null ? (
              <PhoneReference
                references={references}
                reference={reference}
                notes={referenceNotes}
                home={referenceId(place.study, reference.n)}
                onOpen={(n) => openPlace({ ...place, n })}
                onApprove={inspiration.approve}
              />
            ) : (
              <main className="at-phone__main">{setBody(place)}</main>
            )}
          </>
        )}

        {screen === 'proof' && proofRound !== null && (
          <>
            <PhoneHead
              title="Proofs"
              sub={`${proofDesigns.length} file${proofDesigns.length === 1 ? '' : 's'}`}
              onBack={null}
              more={null}
            />
            <main className="at-phone__main">
              <PhoneProofs
                designs={proofDesigns}
                onOpen={(designId) => openDesign(proofRound.id, designId)}
              />
            </main>
          </>
        )}

        {screen === 'catalogue' && cat !== null && openEntry === null && (
          <>
            <PhoneHead
              title={cat === '' ? 'Components' : titled(cat)}
              sub={cat === '' ? catalogueLine() : cat}
              // An empty catalogue has no place in the bar, and there may be no bar.
              onBack={
                catalogue.length === 0
                  ? goIndex
                  : cat === ''
                    ? null
                    : () => openCat(aboveOf(cat).path)
              }
              back={catalogue.length === 0 ? 'the library' : aboveOf(cat).name}
              more={null}
            />
            {/* Keyed, so a folder opens at its top and not where the last list was. */}
            <main className="at-phone__main" key={cat}>
              <PhoneCatalogue path={cat} onOpen={openCat} />
            </main>
          </>
        )}

        {screen === 'catalogue' && openEntry !== null && (
          <>
            {!expanded && (
              <PhoneHead
                title={openEntry.name}
                sub={aboveOf(openEntry.id).name}
                onBack={() => openCat(aboveOf(openEntry.id).path)}
                back={aboveOf(openEntry.id).name}
                // One that cannot be drawn has nothing to expand.
                more={expandRow || null}
              />
            )}
            <PhoneDesign
              noun="component"
              chips={false}
              bare={expanded}
              designs={siblingsOf(openEntry).map(({ id, name, file }) => ({
                id,
                name,
                claim: file,
              }))}
              on={openEntry.id}
              // Not `openCat`: stepping along a folder is not somewhere to come back from.
              onPick={setCat}
              stage={(room) => phoneComponent(openEntry.id, room)}
              tabs={componentTabs(openEntry)}
              pin={null}
            />
          </>
        )}

        {barAt !== null && <PhoneBar places={barPlaces} on={barAt} worktrees={worktrees} />}

        {expanded && (
          <ExpandedBar
            name={phoneCell?.name ?? openEntry?.name ?? focusName ?? ''}
            nudge={nudge}
            touch
            onClose={unexpand}
          />
        )}

        {/* Keyed as the desk's cell is, so a choice part-made is never carried to another. */}
        {exporting !== null && (
          <PhoneExport
            key={exporting.ref}
            target={exporting}
            open={exportFor === exporting.ref}
            onClose={closeExport}
            onSaved={() => setSaves((n) => n + 1)}
          />
        )}

        {!expanded && strandedNotes}
        <Reader ids={declaring} />
      </div>
    )
  }

  return (
    <div className="at-app" data-full={expanded ? '' : undefined}>
      {!expanded && strandedNotes}
      {/* The whole of the chrome while expanded. Spine, header, rails and panel are
          not hidden under it — they are not rendered, so nothing of them can take a
          click, a key or a row of the grid. */}
      {expanded && (
        <ExpandedBar
          name={
            aloneCell?.name ?? (catEntry === null ? focusName : catEntry.split('/').pop()) ?? ''
          }
          nudge={nudge}
          onClose={unexpand}
        />
      )}
      {/* Beside the header, not under it — the spine is the outermost thing on the
          page, and `.at-app` becomes a two-column grid when one is present. It
          holds the four destinations that used to be the strip's first four cells;
          `notes/2026-08/the-spine.md` is why. */}
      {!expanded && (
        <Spine
          /* The screen, not `atIndex` — that state means the URL carries no round and
           no design, which the catalogue satisfies too, and wiring it here lit
           Studies while you were standing in the catalogue. */
          atCollection={screen === 'index'}
          onIndex={goIndex}
          catalogueCount={catalogue.length}
          catIndex={cat === ''}
          onCatalogue={() => {
            openCat('')
          }}
          proofCount={proofDesigns.length}
          atProof={screen === 'proof'}
          onProof={goProof}
          worktrees={worktreeOptions}
          worktree={here?.root ?? ''}
          worktreeLabel={here?.branch ?? '—'}
        />
      )}
      {!expanded && (
        <Header
          screen={screen}
          onEntry={catEntry !== null}
          /*
           * No cell for a proof, on its own screen or in focus on one. The Study
           * cell names the round-level screen you would step back to, and a proof
           * has none — Escape and the spine's own entry are both already the way
           * back, so a cell pointing at the same place is a route that looks like a
           * choice.
           */
          studyTitle={
            screen === 'record'
              ? (record?.title ?? 'Archived study')
              : inProof || screen === 'catalogue'
                ? null
                : (study?.title ?? null)
          }
          // The archive's line counts the same studies, in the same place, once it is drawn.
          summary={
            screen === 'index' && archive.state !== null && archive.state !== 'not-set-up'
              ? ''
              : summary
          }
          viewport={viewport}
          viewports={viewportOptions}
          viewportLabel={viewport === 0 ? 'Full' : String(viewport)}
          onViewport={setViewport}
          zoom={zoom}
          zooms={ZOOMS.map((z) => ({ label: z.label, value: z.value, icon: z.icon }))}
          zoomLabel={ZOOMS.find((z) => z.value === zoom)?.label ?? 'Fit'}
          onZoom={setZoom}
          /* Whatever focus is drawing at 1:1 — a design that produces specimens
           counts whether or not it declared a frame of its own, since the frames
           that matter are its specimens'. Reading only `focusFrame` left
           viewport and zoom live over a screen that ignores both. */
          widget={focusCells.length > 0}
          // A record's level above is the library: the study it names is not here to go to.
          onGrid={
            screen === 'record'
              ? goIndex
              : place === null
                ? goGrid
                : () => openPlace({ ...place, n: null })
          }
          reference={
            reference === null
              ? null
              : {
                  approved: reference.approved !== null,
                  onApprove: () => inspiration.approve(reference.n, reference.approved === null),
                  panelOpen: !beside.hidden,
                  onPanel: () => setBeside((prev) => ({ ...prev, hidden: !prev.hidden })),
                }
          }
          tweaksOpen={!tweaks.hidden}
          tweakless={inProof || blockedEntry !== null}
          onTweaks={() => setTweaks((prev) => ({ ...prev, hidden: !prev.hidden }))}
          onPrompt={copyPrompt}
          promptTarget={promptTarget}
          exporting={exporting}
          panelTab={catCardId !== null ? 'Props' : tab === 'notes' ? 'Notes' : 'Tweaks'}
          onExpand={() => expand('')}
          expandable={expandable}
          rail={
            /* The catalogue's own, and first: it is not a study, so none of the rails
             below apply to it. A trail rather than tabs — those offer siblings to
             switch between, and this names ancestors to go back to. */
            screen === 'catalogue' ? (
              <Trail crumbs={trailTo(cat ?? '')} onOpen={openCat} />
            ) : /* Both rails in focus, outermost first: which round you are in, then
             which of its designs. Two levels of the hierarchy stacked in the
             order they nest, so the strip nearest the canvas is the one whose
             tabs change what the canvas draws. */
            screen === 'record' ? (
              recordRails
            ) : screen === 'inspiration' && reference !== null && place !== null ? (
              <ReferenceRail
                references={references ?? []}
                on={reference.n}
                onOpen={(n) => openPlace({ ...place, n })}
              />
            ) : screen === 'grid' || screen === 'inspiration' ? (
              <>
                {studyRecords}
                {roundsRail}
                {roundLine}
              </>
            ) : screen === 'focus' ? (
              <>
                {roundsRail}
                <StepRail
                  label="Designs"
                  noun="design"
                  wraps
                  activeId={focusId}
                  onSelect={openFocus}
                  items={designs.map((v) => {
                    const about = describe(v.name, metaMap[v.id])
                    return {
                      id: v.id,
                      primary: about.name,
                      secondary: about.claim,
                      title: '← / → to step',
                    }
                  })}
                />
                {roundLine}
              </>
            ) : null
          }
        />
      )}

      {/*
       * Attached, the card is a column of this grid and the canvas reflows into
       * what is left; detached, it is an overlay in the anchor below and the
       * canvas runs on underneath it at full width. Same card, two places in the
       * tree — which is the whole difference between the two modes.
       */}
      <div
        className="at-body"
        data-panel={cardShown && card.mode === 'attached' ? card.side : undefined}
      >
        {card.mode === 'attached' && cardShown}

        <div className="at-canvas" ref={stageRef}>
          {/*
            One entry, on the stage. It keys its knob values by the same id everything
            else does, so a catalogue entry's tweaks persist and share a link exactly as
            a design's do — the panel above has no idea which it is driving.
          */}
          {/*
            A component whose props type cannot supply a required value gets the reason
            and the remedy instead of a frame. Not an error page — nothing failed, and
            mounting it to watch it throw would turn a missing fixture into a stack trace.
          */}
          {screen === 'catalogue' && blockedEntry !== null && (
            <CatalogueBlocked entry={blockedEntry} />
          )}

          {/*
            Broken is not blocked, and they get different screens. Blocked is static and
            known before anything runs; this is only knowable by rendering, and is usually
            missing context rather than missing data. The frame stays mounted underneath —
            hidden rather than removed — so the failure is not also a dead end: change a
            knob and it renders again, and clears this if it recovers.
          */}
          {screen === 'catalogue' && openEntry !== null && blockedEntry === null && catBroke && (
            <CatalogueBroken
              entry={openEntry}
              message={catBroke.message}
              wrapped={hasWrapper}
              {...(catBroke.stack === undefined ? {} : { stack: catBroke.stack })}
            />
          )}

          {/*
            The stage is hidden by inline style rather than the `hidden` attribute, because
            `.at-stage` sets `display` in the stylesheet and beats the attribute's UA rule —
            which left the raw stack sitting directly under the screen explaining it.
          */}
          {screen === 'catalogue' && catEntry !== null && blockedEntry === null && (
            <div
              className="at-stage"
              /* A component at its own size, so expanded it sits the way one
                 specimen does: centred, the window its paper. */
              data-full={expanded ? 'alone' : undefined}
              style={catBroke === null ? undefined : { display: 'none' }}
            >
              <div className="at-stage__surface">
                <DesignFrame
                  designId={CATALOGUE + catEntry}
                  expanded={expanded}
                  values={valuesMap[CATALOGUE + catEntry] ?? {}}
                  width={frameWidth}
                  height={frameHeight}
                  scale={scale}
                  /*
                   * Both, and they are not the same switch: `fits` shrinks the width to
                   * what was painted, `grows` takes the height from it too. With only
                   * `fits`, a catalogue entry got its measured width and kept the stage's
                   * height — a chip drew as a 35px column 570px tall.
                   */
                  grows
                  fits
                  label={catEntry}
                  onError={(message, fatal, stack) => {
                    // Only fatal: an error out of a click handler leaves the component on
                    // screen, and swapping it for an explanation would be a worse picture
                    // than the working one it replaced.
                    setCatBroke(
                      fatal ? { message, ...(stack === undefined ? {} : { stack }) } : null,
                    )
                  }}
                />
              </div>
            </div>
          )}

          {screen === 'catalogue' && cat === '' && <CatalogueIndex onOpen={openCat} />}

          {screen === 'catalogue' && catDir !== null && (
            <CatalogueDir path={catDir} onOpen={openCat} />
          )}

          {screen === 'index' && (
            <WithArchive
              archive={archive}
              entries={entries}
              show={show}
              onShow={setShow}
              onRetry={retry}
            >
              <StudiesIndex
                entries={listed}
                archive={archive}
                onOpen={openStudy}
                onRecord={openRecord}
              />
            </WithArchive>
          )}

          {screen === 'record' && recordBody}

          {screen === 'inspiration' &&
            place !== null &&
            (reference === null ? (
              setBody(place)
            ) : (
              <ReferenceStage
                reference={reference}
                notes={referenceNotes}
                pinning={!beside.hidden}
              />
            ))}

          {/* One card per file, each opening focus. `openDesign` rather than
              `openFocus` because these belong to a round that is not the one
              selected underneath — see its comment. */}
          {screen === 'proof' && proofRound !== null && (
            <ProofIndex
              designs={proofDesigns}
              onOpen={(designId) => openDesign(proofRound.id, designId)}
            />
          )}

          {screen === 'grid' && round && (
            <Grid
              designs={designs}
              metaMap={metaMap}
              specimensMap={specimensMap}
              controlsMap={controlsMap}
              valuesMap={valuesMap}
              activeId={focusId}
              roundLabel={round.name}
              columns={GRID_COLUMNS}
              onFocus={openFocus}
            />
          )}

          {/*
           * The one branch focus has, and it asks whether this is a page.
           *
           * A widget — one of them or four — is drawn at the width it declared,
           * at 1:1, with its claim and its argument on the canvas beside it. A
           * page is sized by the viewport, so it goes to the stage where
           * viewport, zoom and fit are the design question, and it gets no
           * caption: a page fills its frame, and there is no margin to put one
           * in that is not taken from the design.
           */}
          {screen === 'focus' && focusDesign && aloneCell !== null && (
            <Alone cell={aloneCell} values={valuesMap[focusDesign.id] ?? {}} />
          )}

          {screen === 'focus' && focusDesign && aloneCell === null && focusCells.length > 0 && (
            <Specimens
              cells={focusCells}
              values={valuesMap[focusDesign.id] ?? {}}
              onCopy={copyCell}
              /* On the expanded sheet too: from the whole to one of it is the same
                 step wherever the sheet is drawn. */
              onExpand={expand}
              expanded={expanded}
              proof={inProof}
              pinning={pinning}
              /* No markers while expanded: it is for looking, and a pin is an
                 invitation back to a panel that is not there. */
              pinsFor={expanded ? undefined : pinsFor}
              onOrphans={noteOrphans}
              /* The *design's* name, not the cell's. A specimen cell's `name` is
                 that specimen's caption, so passing it wrote lines reading
                 `⟨Focused · focus · span …⟩` — the specimen twice, in two
                 spellings, and the design nowhere. `notes.md` is per round, so
                 the design is the one thing a line has to name to be findable. */
              onPin={(cell, pin) =>
                onPin(cell.designId, focusName ?? focusDesign.name, cell.specimen, pin)
              }
            />
          )}

          {screen === 'focus' && focusDesign && focusCells.length === 0 && (
            <div
              className="at-stage"
              /* A fit shrinks to its content, so it is one thing at its own size
                 and sits like a specimen alone; a page fills the window. Pending
                 counts as a fit here for the reason it does below. */
              data-full={expanded ? (focusFits || focusPending ? 'alone' : 'page') : undefined}
            >
              <div className="at-stage__surface">
                <DesignFrame
                  designId={focusDesign.id}
                  expanded={expanded}
                  values={valuesMap[focusDesign.id] ?? {}}
                  width={frameWidth}
                  height={frameHeight}
                  scale={scale}
                  /* A fit takes the viewport as a *cap* rather than a size, so
                     the surface shrinks to whatever the content actually wanted
                     and the Viewport cell becomes the ceiling you are testing
                     against rather than the width you are stuck with. */
                  grows={focusFits || focusPending}
                  fits={focusFits || focusPending}
                  pinning={pinning}
                  pins={expanded ? undefined : pinsFor(focusDesign.id, null)}
                  onOrphans={noteOrphans}
                  onPin={(pin) => onPin(focusDesign.id, focusName ?? focusDesign.name, null, pin)}
                />
              </div>
            </div>
          )}
        </div>

        {card.mode === 'detached' && cardShown && (
          <div className="at-panel__anchor" data-side={card.side}>
            {cardShown}
          </div>
        )}
      </div>

      {/* Nothing to see. It executes the designs so this document does not have
          to — `app/ui/Reader.tsx`, and `app/lib/declare.ts` for why. */}
      <Reader ids={declaring} />
    </div>
  )
}

// Nothing, unless the server wrote a built gallery's state into the page.
startBuilt()
startPictures()
awaitCatalogue()

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root to render into')

createRoot(root).render(
  <StrictMode>
    <Toasts>
      <App />
    </Toasts>
  </StrictMode>,
)
