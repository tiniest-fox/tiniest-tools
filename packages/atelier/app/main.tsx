import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { loaders, projects, type ManifestProject } from 'virtual:atelier-manifest'
import { describe, minWidthOf, reconcile, type Controls, type Meta, type Values } from './lib/controls'
import { decodeValues, loadPrefs, loadValues, storePrefs, storeValues } from './lib/state'
import { Panel } from './ui/Panel'
import { VariantFrame } from './ui/VariantFrame'
import './chrome.css'

const TILE_WIDTH = 400
const TILE_RENDER_WIDTH = 1280
const TILE_RENDER_HEIGHT = 850
/** .at-stage padding (22px) plus the .at-stage__surface border (1px), both sides. */
const STAGE_INSET = 46
const VIEWPORTS = [
  { label: 'Phone', width: 390 },
  { label: 'Tablet', width: 768 },
  { label: 'Laptop', width: 1280 },
  { label: 'Full', width: 0 },
] as const
const ZOOMS = [
  { label: 'Fit', value: 0 },
  { label: '50%', value: 0.5 },
  { label: '75%', value: 0.75 },
  { label: '100%', value: 1 },
] as const

type Theme = 'light' | 'dark'

function useUrlState() {
  const params = new URLSearchParams(location.search)
  return {
    project: params.get('p'),
    variant: params.get('v'),
    seed: params.get('s') ? decodeValues(params.get('s')!) : null,
  }
}

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}

function Rail({
  active,
  onSelect,
}: {
  active: string | null
  onSelect: (id: string) => void
}) {
  const byMonth = useMemo(() => {
    const map = new Map<string, ManifestProject[]>()
    for (const project of projects) {
      if (!map.has(project.month)) map.set(project.month, [])
      map.get(project.month)!.push(project)
    }
    return [...map.entries()]
  }, [])

  return (
    <nav className="at-rail">
      <div className="at-rail__brand">
        <b>atelier</b>
        <span>design scaffold</span>
      </div>
      <div className="at-rail__list">
        {byMonth.map(([month, list]) => (
          <div key={month}>
            <div className="at-rail__month">{month}</div>
            {list.map((project) => (
              <button
                key={project.id}
                className="at-rail__item"
                aria-current={project.id === active}
                onClick={() => onSelect(project.id)}
              >
                <span>{project.title}</span>
                <span className="at-rail__count">{project.variants.length}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </nav>
  )
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { label: string; value: T; disabled?: boolean; title?: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="at-seg">
      {options.map((option) => (
        <button
          key={String(option.value)}
          aria-pressed={option.value === value}
          disabled={option.disabled}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function App() {
  const url = useUrlState()
  const seeded = useRef(false)

  const initialProject =
    projects.find((p) => p.id === url.project) ??
    projects.find((p) => p.variants.some((v) => v.id === url.variant)) ??
    projects[0] ??
    null

  const [projectId, setProjectId] = useState<string | null>(initialProject?.id ?? null)
  const [focusId, setFocusId] = useState<string | null>(url.variant)

  // Theme, viewport and zoom are how *you* like to look at things, so they are
  // restored on load rather than snapping back to the defaults every reload.
  const [prefs] = useState(() => loadPrefs({ theme: 'light', viewport: 0, zoom: 0 }))
  const [theme, setTheme] = useState<Theme>(prefs.theme)
  const [viewport, setViewport] = useState<number>(
    VIEWPORTS.some((v) => v.width === prefs.viewport) ? prefs.viewport : 0,
  )
  const [zoom, setZoom] = useState<number>(ZOOMS.some((z) => z.value === prefs.zoom) ? prefs.zoom : 0)

  useEffect(() => {
    storePrefs({ theme, viewport, zoom })
  }, [theme, viewport, zoom])
  const [controlsMap, setControlsMap] = useState<Record<string, Controls>>({})
  const [valuesMap, setValuesMap] = useState<Record<string, Values>>({})
  const [metaMap, setMetaMap] = useState<Record<string, Meta>>({})

  const project = projects.find((p) => p.id === projectId) ?? null
  const [stageRef, stageSize] = useElementSize<HTMLDivElement>()

  // Read each variant's control manifest up front so tiles render with the
  // user's stored tweaks rather than flashing defaults first.
  useEffect(() => {
    if (!project) return
    let cancelled = false
    for (const variant of project.variants) {
      if (controlsMap[variant.id]) continue
      loaders[variant.id]?.()
        .then((mod) => {
          if (cancelled) return
          const controls = ((mod.controls as Controls) ?? {}) as Controls
          const seed = !seeded.current && url.variant === variant.id ? url.seed : null
          if (seed) seeded.current = true
          setControlsMap((prev) => ({ ...prev, [variant.id]: controls }))
          setMetaMap((prev) => ({ ...prev, [variant.id]: (mod.meta as Meta) ?? {} }))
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
  }, [project])

  // Keep the URL in step so a reload — or a link you paste to yourself — lands
  // back on the same screen.
  useEffect(() => {
    const params = new URLSearchParams()
    if (projectId) params.set('p', projectId)
    if (focusId) params.set('v', focusId)
    history.replaceState(null, '', `${location.pathname}?${params}`)
  }, [projectId, focusId])

  const setValues = useCallback((variantId: string, values: Values) => {
    setValuesMap((prev) => ({ ...prev, [variantId]: values }))
    storeValues(variantId, values)
  }, [])

  const focusVariant = project?.variants.find((v) => v.id === focusId) ?? null

  // A design may declare the narrowest viewport it is meant for. Presets below
  // that are disabled rather than silently rendering a layout nobody designed.
  const focusMinWidth = minWidthOf(focusVariant ? metaMap[focusVariant.id] : null)

  useEffect(() => {
    if (focusMinWidth && viewport !== 0 && viewport < focusMinWidth) setViewport(0)
  }, [focusMinWidth, viewport])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!project) return
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return

      if (event.key === 'Escape' && focusId) {
        setFocusId(null)
        return
      }
      if (!focusVariant) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const index = project.variants.findIndex((v) => v.id === focusVariant.id)
      const next = event.key === 'ArrowLeft' ? index - 1 : index + 1
      const wrapped = (next + project.variants.length) % project.variants.length
      setFocusId(project.variants[wrapped].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [project, focusId, focusVariant])

  if (!project) {
    return (
      <div className="at-empty">
        <p>No variants yet.</p>
        <p>
          Create one with <code>atelier new &lt;project&gt;</code>, then drop{' '}
          <code>.tsx</code> files beside it. This page picks them up automatically.
        </p>
      </div>
    )
  }

  // The frame sits inside .at-stage, so the space it can actually occupy is the
  // canvas minus that stage's padding and the surface border. Measuring against
  // the raw canvas makes "Full" overflow by exactly this much and clips the
  // design on both sides.
  const stageWidth = Math.max(320, stageSize.width - STAGE_INSET)
  const stageHeight = Math.max(320, (stageSize.height || 800) - STAGE_INSET)

  const frameWidth = viewport === 0 ? Math.floor(stageWidth) : viewport
  const fitScale = stageSize.width ? Math.min(1, stageWidth / frameWidth) : 1
  const scale = zoom === 0 ? fitScale : zoom
  const frameHeight = Math.max(400, Math.floor(stageHeight / scale))
  const tileScale = TILE_WIDTH / TILE_RENDER_WIDTH

  return (
    <div className="at-shell" data-panel={focusVariant ? 'shown' : 'hidden'}>
      <Rail
        active={projectId}
        onSelect={(id) => {
          setProjectId(id)
          setFocusId(null)
        }}
      />

      <main className="at-main">
        <div className="at-toolbar">
          {focusVariant ? (
            <>
              <button className="at-btn" onClick={() => setFocusId(null)}>
                ← All
              </button>
              <Segmented
                options={project.variants.map((v) => ({
                  label: describe(v.name, metaMap[v.id]).name,
                  value: v.id,
                }))}
                value={focusVariant.id}
                onChange={setFocusId}
              />
              <span className="at-kbd">← →</span>
              {focusMinWidth > 0 && (
                <span className="at-note" title={`This design declares a floor of ${focusMinWidth}px`}>
                  {focusMinWidth >= 1024 ? 'desktop only' : `≥ ${focusMinWidth}px`}
                </span>
              )}
            </>
          ) : (
            <div className="at-toolbar__title">
              <b>{project.title}</b>
              <span>
                {project.variants.length} option{project.variants.length === 1 ? '' : 's'} · click to
                focus
              </span>
            </div>
          )}

          <div className="at-spacer" />

          {focusVariant && (
            <>
              <Segmented
                options={VIEWPORTS.map((v) => {
                  const blocked = v.width > 0 && v.width < focusMinWidth
                  return {
                    label: v.label,
                    value: v.width,
                    disabled: blocked,
                    title: blocked
                      ? `${describe(focusVariant.name, metaMap[focusVariant.id]).name} is not designed below ${focusMinWidth}px`
                      : undefined,
                  }
                })}
                value={viewport}
                onChange={setViewport}
              />
              <Segmented options={ZOOMS} value={zoom} onChange={setZoom} />
            </>
          )}
          <Segmented
            options={[
              { label: 'Light', value: 'light' as Theme },
              { label: 'Dark', value: 'dark' as Theme },
            ]}
            value={theme}
            onChange={setTheme}
          />
        </div>

        <div className="at-canvas" ref={stageRef}>
          {focusVariant ? (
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
          ) : (
            <div className="at-gallery">
              {project.variants.map((variant) => {
                const about = describe(variant.name, metaMap[variant.id])
                return (
                  <button
                    key={variant.id}
                    className="at-tile"
                    onClick={() => setFocusId(variant.id)}
                  >
                    <div className="at-tile__surface">
                      <VariantFrame
                        variantId={variant.id}
                        values={valuesMap[variant.id] ?? {}}
                        theme={theme}
                        width={TILE_RENDER_WIDTH}
                        height={TILE_RENDER_HEIGHT}
                        scale={tileScale}
                        interactive={false}
                      />
                    </div>
                    <div className="at-tile__label">
                      <b>{about.name}</b>
                      <span>{variant.basename}</span>
                    </div>
                    {about.claim ? (
                      <div className="at-tile__claim">{about.claim}</div>
                    ) : (
                      <div className="at-tile__claim at-tile__claim--missing">
                        no claim — add meta.claim to {variant.basename}
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </main>

      {focusVariant && (
        <Panel
          variantId={focusVariant.id}
          title={describe(focusVariant.name, metaMap[focusVariant.id]).name}
          controls={controlsMap[focusVariant.id] ?? {}}
          values={valuesMap[focusVariant.id] ?? {}}
          onChange={(values) => setValues(focusVariant.id, values)}
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
