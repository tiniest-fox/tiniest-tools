// First, deliberately: the base sheet's cross-cutting rules qualify selectors the
// component sheets define, and at equal specificity the later rule wins.
import './chrome.css'
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { loaders, projects } from 'virtual:atelier-manifest'
import {
  describe,
  minWidthOf,
  reconcile,
  type Controls,
  type Meta,
  type Values,
} from './lib/controls'
import { resolveRound, resolveVariant } from './lib/refs'
import { decodeValues, loadPrefs, loadValues, storePrefs, storeValues } from './lib/state'
import { parseMessage } from './lib/messages'
import { useElementSize } from './lib/useElementSize'
import { Exploration } from './ui/Exploration'
import { Header, type Screen } from './ui/header/Header'
import { ExplorationsIndex } from './ui/Index'
import { TabRail } from './ui/header/TabRail'
import { Toasts, useToast } from './ui/Toast'
import { Tweaks } from './ui/Tweaks'
import { VariantFrame } from './ui/VariantFrame'

/** .at-stage padding (28px) plus the surface border (1px), both sides. */
const STAGE_INSET = 58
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

type Theme = 'light' | 'dark'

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
     * reads as unrelated. Resolving at the edge is what stops a loose `?v=` from
     * focusing the right design and silently dropping its knob values.
     */
    const round = resolveRound(params.get('p'), projects)
    return {
      // A round id contains its project's, so one parameter locates both.
      round,
      variant: resolveVariant(params.get('v'), projects, round),
      up: params.get('up') === '1',
      seed: seed === null ? null : decodeValues(seed),
    }
  })[0]
}

/** Every round in the library, by id, with the project it belongs to. */
const rounds = new Map(
  projects.flatMap((p) => p.versions.map((v) => [v.id, { project: p, version: v }] as const)),
)

/** A round by id, tolerating the id being absent — which is the usual case here. */
function roundOf(id: string | null | undefined) {
  if (id === null || id === undefined) return null
  return rounds.get(id) ?? null
}

/** The round a design belongs to — `?v=` names a variant, not the round holding it. */
function roundHolding(variantId: string | null) {
  if (variantId === null) return null
  const found = [...rounds.values()].find((r) => r.version.variants.some((v) => v.id === variantId))
  return found ?? null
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

  // Open where you left off — the same exploration the index puts first, so
  // what the tool opens and what the page leads with cannot disagree.
  const mostRecent = useMemo(
    () => projects.toSorted((a, b) => b.created - a.created)[0] ?? null,
    [],
  )

  const initialRound =
    roundOf(url.round) ??
    roundHolding(url.variant) ??
    // The newest round of it: a project you return to, you return to the front of.
    roundOf(mostRecent?.versions.at(-1)?.id)

  const [roundId, setRoundId] = useState<string | null>(initialRound?.version.id ?? null)
  const [focusId, setFocusId] = useState<string | null>(url.variant)
  // The index has to be representable while a project is still selected, or
  // going up and reloading would drop you straight back down into it.
  const [atIndex, setAtIndex] = useState(url.up || projects.length === 0)

  const [prefs] = useState(() =>
    loadPrefs({
      theme: 'light',
      viewport: 0,
      zoom: 0,
      tweaks: { side: 'right', mode: 'detached', hidden: false },
    }),
  )
  const [theme, setTheme] = useState<Theme>(prefs.theme)
  const [viewport, setViewport] = useState<number>(
    VIEWPORTS.some((v) => v.width === prefs.viewport) ? prefs.viewport : 0,
  )
  const [zoom, setZoom] = useState<number>(
    ZOOMS.some((z) => z.value === prefs.zoom) ? prefs.zoom : 0,
  )
  const [tweaks, setTweaks] = useState(prefs.tweaks)

  const [controlsMap, setControlsMap] = useState<Record<string, Controls>>({})
  const [valuesMap, setValuesMap] = useState<Record<string, Values>>({})
  const [metaMap, setMetaMap] = useState<Record<string, Meta>>({})

  const current = roundId ? (rounds.get(roundId) ?? null) : null
  const project = current?.project ?? null
  const version = current?.version ?? null
  // Memoised because two effects list it: `version?.variants ?? []` is a new
  // array on every render, and either effect would then re-subscribe on each one.
  const designs = useMemo(() => version?.variants ?? [], [version])
  const [stageRef, stageSize] = useElementSize<HTMLDivElement>()

  useEffect(() => {
    storePrefs({ theme, viewport, zoom, tweaks })
  }, [theme, viewport, zoom, tweaks])

  // Read each variant's control manifest up front so previews render with the
  // user's stored tweaks rather than flashing defaults first.
  //
  // `controlsMap` is both read and written here, so this re-enters once per load
  // it finishes — and each pass then skips everything already in hand. The seed
  // is applied at most once whatever happens, which is what `seeded` is for.
  useEffect(() => {
    if (!version) return undefined
    let cancelled = false
    for (const variant of version.variants) {
      if (controlsMap[variant.id]) continue
      loaders[variant.id]?.()
        .then((mod) => {
          if (cancelled) return
          const controls = (mod['controls'] ?? {}) as Controls
          const seed = !seeded.current && url.variant === variant.id ? url.seed : null
          if (seed) seeded.current = true
          setControlsMap((prev) => ({ ...prev, [variant.id]: controls }))
          setMetaMap((prev) => ({ ...prev, [variant.id]: mod['meta'] ?? {} }))
          setValuesMap((prev) => ({
            ...prev,
            [variant.id]: reconcile(controls, seed ?? loadValues(variant.id)),
          }))
        })
        .catch(() => {
          /* the frame surfaces the real error with a stack */
        })
    }
    return () => {
      cancelled = true
    }
  }, [version, controlsMap, url.variant, url.seed])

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
      const variant = designs.find((v) => v.id === message.variantId)
      const name = variant ? describe(variant.name, metaMap[variant.id]).name : message.variantId
      for (const issue of message.issues) console.warn(`atelier · ${name} — ${issue}`)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [designs, metaMap])

  useEffect(() => {
    const params = new URLSearchParams()
    if (roundId) params.set('p', roundId)
    if (focusId) params.set('v', focusId)
    if (atIndex) params.set('up', '1')
    history.replaceState(null, '', `${location.pathname}?${params}`)
  }, [roundId, focusId, atIndex])

  const setValues = useCallback((variantId: string, values: Values) => {
    setValuesMap((prev) => ({ ...prev, [variantId]: values }))
    storeValues(variantId, values)
  }, [])

  const focusVariant = designs.find((v) => v.id === focusId) ?? null
  const screen: Screen = atIndex ? 'index' : focusVariant ? 'focus' : 'exploration'

  const focusMinWidth = minWidthOf(focusVariant ? metaMap[focusVariant.id] : null)

  useEffect(() => {
    if (focusMinWidth && viewport !== 0 && viewport < focusMinWidth) setViewport(0)
  }, [focusMinWidth, viewport])

  const goIndex = useCallback(() => {
    setAtIndex(true)
    setFocusId(null)
  }, [])

  const goExploration = useCallback(() => {
    setAtIndex(false)
    setFocusId(null)
  }, [])

  // The index deals in projects; opening one means opening its newest round.
  const openProject = useCallback((id: string) => {
    const latest = projects.find((p) => p.id === id)?.versions.at(-1)
    if (!latest) return
    setRoundId(latest.id)
    setFocusId(null)
    setAtIndex(false)
  }, [])

  const openRound = useCallback((id: string) => {
    setRoundId(id)
    setFocusId(null)
  }, [])

  const openFocus = useCallback((id: string) => {
    setFocusId(id)
    setAtIndex(false)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return

      if (event.key === 'Escape') {
        if (focusId) goExploration()
        else if (!atIndex) goIndex()
        return
      }
      if (!focusVariant) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const index = designs.findIndex((v) => v.id === focusVariant.id)
      const next = event.key === 'ArrowLeft' ? index - 1 : index + 1
      const wrapped = designs[(next + designs.length) % designs.length]
      if (wrapped) setFocusId(wrapped.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [designs, focusId, focusVariant, atIndex, goExploration, goIndex])

  // A menu has room to show a preset the design was never drawn for rather than
  // skipping it silently the way a cycling cell had to. It used to say why, in
  // words, which cost the list ~170px of width on two greyed-out rows.
  const viewportOptions = VIEWPORTS.map((v) => ({
    label: v.width === 0 ? 'Full width' : `${v.label} · ${v.width}`,
    value: v.width,
    icon: v.icon,
    disabled: v.width > 0 && v.width < focusMinWidth,
  }))

  const totalDesigns = projects.reduce(
    (n, p) => n + p.versions.reduce((m, v) => m + v.variants.length, 0),
    0,
  )
  const summary =
    screen === 'index'
      ? `${projects.length} exploration${projects.length === 1 ? '' : 's'} · ${totalDesigns} designs`
      : screen === 'exploration' && version
        ? `${designs.length} design${designs.length === 1 ? '' : 's'} · ${version.name}`
        : ''

  // Tweaks belong to a design, and you only have a design in focus.
  const showTweaks = screen === 'focus' && focusVariant !== null && !tweaks.hidden
  const focusName = focusVariant ? describe(focusVariant.name, metaMap[focusVariant.id]).name : null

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
   * state happens to be non-null. The library holds on to the project and design
   * you last had open so that going back costs nothing, so `project` outlives the
   * screen that was showing it — read it directly and the library ends up titled
   * after a project it is not displaying.
   */
  const crumbs =
    screen === 'index' ? [] : screen === 'focus' ? [focusName, project?.title] : [project?.title]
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
      ? `${project?.title ?? 'this set'} / ${version?.name ?? ''}`.trim()
      : `${project?.title ?? 'this set'} / ${focusName}`

  const tweaksCard = focusVariant && (
    <Tweaks
      key={focusVariant.id}
      variantId={focusVariant.id}
      title={describe(focusVariant.name, metaMap[focusVariant.id]).name}
      where={where}
      controls={controlsMap[focusVariant.id] ?? {}}
      values={valuesMap[focusVariant.id] ?? {}}
      onChange={(values) => setValues(focusVariant.id, values)}
      side={tweaks.side}
      mode={tweaks.mode}
      onDock={(dock) => setTweaks((prev) => ({ ...prev, ...dock }))}
      onClose={() => setTweaks((prev) => ({ ...prev, hidden: true }))}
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
  const promptTarget = focusName ?? 'Round'

  const copyPrompt = () => {
    const round = roundId ?? version?.id ?? null
    if (round === null) {
      say('Nothing on screen to reference yet', 'error')
      return
    }
    const line = focusVariant
      ? `Let's work on ${round} (${promptTarget}). Run \`atelier brief ${focusVariant.id}\` to get up to speed.`
      : `Let's work on ${round}. Run \`atelier brief ${round}\` to get up to speed.`

    navigator.clipboard.writeText(line).then(
      () => say(`Copied handoff prompt for ${where}`),
      () => say('Clipboard blocked — nothing was copied', 'error'),
    )
  }

  const stageWidth = Math.max(320, stageSize.width - STAGE_INSET)
  const stageHeight = Math.max(320, (stageSize.height || 800) - STAGE_INSET)
  const frameWidth = viewport === 0 ? Math.floor(stageWidth) : viewport
  const fitScale = stageSize.width ? Math.min(1, stageWidth / frameWidth) : 1
  const scale = zoom === 0 ? fitScale : zoom
  const frameHeight = Math.max(400, Math.floor(stageHeight / scale))

  return (
    <div className="at-app">
      <Header
        screen={screen}
        projectTitle={project?.title ?? null}
        summary={summary}
        theme={theme}
        themes={[
          { label: 'Light', value: 'light', icon: 'sun' },
          { label: 'Dark', value: 'dark', icon: 'moon' },
        ]}
        onTheme={setTheme}
        viewport={viewport}
        viewports={viewportOptions}
        viewportLabel={viewport === 0 ? 'Full' : String(viewport)}
        onViewport={setViewport}
        zoom={zoom}
        zooms={ZOOMS.map((z) => ({ label: z.label, value: z.value, icon: z.icon }))}
        zoomLabel={ZOOMS.find((z) => z.value === zoom)?.label ?? 'Fit'}
        onZoom={setZoom}
        onIndex={goIndex}
        onExploration={goExploration}
        tweaksOpen={!tweaks.hidden}
        onTweaks={() => setTweaks((prev) => ({ ...prev, hidden: !prev.hidden }))}
        onPrompt={copyPrompt}
        promptTarget={promptTarget}
        rail={
          /* Rounds are only worth a rail once there is more than one — a strip
             holding a single "v1" tells you nothing you cannot read above. */
          screen === 'exploration' && project && project.versions.length > 1 ? (
            <TabRail
              label="Rounds"
              activeId={roundId}
              onSelect={openRound}
              items={project.versions.map((v) => ({
                id: v.id,
                primary: v.name,
                trailing: `${v.variants.length}`,
              }))}
            />
          ) : screen === 'focus' ? (
            <TabRail
              label="Designs"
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
          ) : null
        }
      />

      {/*
       * Attached, the card is a column of this grid and the canvas reflows into
       * what is left; detached, it is an overlay in the anchor below and the
       * canvas runs on underneath it at full width. Same card, two places in the
       * tree — which is the whole difference between the two modes.
       */}
      <div
        className="at-body"
        data-tweaks={showTweaks && tweaks.mode === 'attached' ? tweaks.side : undefined}
      >
        {showTweaks && tweaks.mode === 'attached' && tweaksCard}

        <div className="at-canvas" ref={stageRef}>
          {screen === 'index' && (
            <ExplorationsIndex projects={projects} theme={theme} onOpen={openProject} />
          )}

          {screen === 'exploration' && version && (
            <Exploration
              variants={designs}
              metaMap={metaMap}
              controlsMap={controlsMap}
              valuesMap={valuesMap}
              theme={theme}
              activeId={focusId}
              versionLabel={version.name}
              columns={GRID_COLUMNS}
              onFocus={openFocus}
            />
          )}

          {screen === 'focus' && focusVariant && (
            <div className="at-stage">
              <div className="at-stage__surface">
                <VariantFrame
                  variantId={focusVariant.id}
                  values={valuesMap[focusVariant.id] ?? {}}
                  theme={theme}
                  width={frameWidth}
                  height={frameHeight}
                  scale={scale}
                />
              </div>
            </div>
          )}
        </div>

        {showTweaks && tweaks.mode === 'detached' && (
          <div className="at-tweaks__anchor" data-side={tweaks.side}>
            {tweaksCard}
          </div>
        )}
      </div>
    </div>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root to render into')

createRoot(root).render(
  <StrictMode>
    <Toasts>
      <App />
    </Toasts>
  </StrictMode>,
)
