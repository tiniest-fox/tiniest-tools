import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { loaders } from 'virtual:atelier-manifest'
import { propsOf, reconcile, type Controls, type Values } from './lib/controls'
import { decodeValues } from './lib/state'
import { checkControls, checkTags } from './lib/validate'
import 'virtual:atelier-css'

type Loaded = { Component: React.ComponentType<Record<string, unknown>>; controls: Controls }

const params = new URLSearchParams(location.search)
const variantId = params.get('v') ?? ''
const initialFromUrl = params.get('s') ? decodeValues(params.get('s')!) : null

function applyTheme(theme: string) {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light'
}

/**
 * `fatal` says whether anything is still on screen. A render or import error
 * leaves the frame showing a stack; an error from a click handler leaves the
 * design standing, so the index must not swap a working preview for a
 * placeholder over one broken button.
 */
function report(message: string, fatal: boolean) {
  parent.postMessage({ type: 'atelier:error', variantId, message, fatal }, '*')
  /*
   * Parked on the window as well, because `atelier shot` cannot see this any
   * other way: Playwright's `pageerror` never fires for an error a boundary
   * caught, so a variant that renders nothing but a stack trace would otherwise
   * be photographed and reported as a success.
   */
  const win = window as { __atelierErrors?: string[] }
  ;(win.__atelierErrors ??= []).push(fatal ? `not rendering — ${message}` : `threw — ${message}`)
}

const styles = {
  font: '12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace',
  color: '#b91c1c',
  background: '#fef2f2',
} as const

/*
 * Error boundaries see render, not the rest of the component's life — a variant
 * that throws from an effect, a timer or a click handler would otherwise fail
 * with nothing said anywhere. Registered before React mounts so the load itself
 * is covered.
 */
window.addEventListener('error', (event) => {
  report(event.error?.message ?? event.message, false)
})
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason
  report(reason instanceof Error ? reason.message : String(reason), false)
})

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    report(error.message, true)
  }

  render() {
    if (this.state.error) {
      return (
        <pre style={{ margin: 0, padding: 24, whiteSpace: 'pre-wrap', ...styles }}>
          {this.state.error.stack ?? this.state.error.message}
        </pre>
      )
    }
    return this.props.children
  }
}

function Frame() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [values, setValues] = useState<Values>({})

  useEffect(() => {
    const load = loaders[variantId]
    if (!load) {
      setFailure(`Unknown variant: ${variantId || '(none)'}`)
      return
    }
    let cancelled = false
    load()
      .then((mod) => {
        if (cancelled) return
        const Component = mod.default as Loaded['Component'] | undefined
        if (typeof Component !== 'function') {
          throw new Error('variant has no default export — it must `export default` a component')
        }
        const controls = ((mod.controls as Controls) ?? {}) as Controls
        setLoaded({ Component, controls })
        // The parent may have answered the handshake before this import
        // resolved. Reconcile onto whatever is already here rather than
        // resetting to defaults and losing the user's tweaks.
        setValues((prev) =>
          reconcile(controls, Object.keys(prev).length > 0 ? prev : initialFromUrl),
        )
        parent.postMessage({ type: 'atelier:controls', variantId, controls }, '*')
      })
      .catch((err: Error) => {
        if (cancelled) return
        setFailure(err.message)
        report(err.message, true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // The parent owns the knobs; this frame just renders whatever it is told.
  useEffect(() => {
    if (parent === window) return

    let answered = false
    function onMessage(event: MessageEvent) {
      const data = event.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'atelier:values' && data.variantId === variantId) {
        answered = true
        setValues(data.values as Values)
      }
      if (data.type === 'atelier:theme') applyTheme(String(data.theme))
    }
    window.addEventListener('message', onMessage)

    // Keep announcing until the parent answers: whichever side mounts first, the
    // handshake completes.
    const announce = () => parent.postMessage({ type: 'atelier:ready', variantId }, '*')
    announce()
    let tries = 0
    const timer = setInterval(() => {
      if (answered || ++tries > 30) clearInterval(timer)
      else announce()
    }, 100)

    return () => {
      clearInterval(timer)
      window.removeEventListener('message', onMessage)
    }
  }, [])

  useEffect(() => {
    if (!loaded) return
    // Signals to `atelier shot` that the variant has painted with real values.
    document.documentElement.setAttribute('data-atelier-ready', 'true')

    /*
     * The manifest and the markup are only both in hand here. Parked on the
     * window as well as posted, so `atelier shot` can read it out of a page it
     * loaded directly — which is what puts these in front of the agent during
     * its own review, before the user ever sees the design.
     */
    const issues = [...checkControls(loaded.controls), ...checkTags(loaded.controls, document)]
    ;(window as { __atelierLint?: string[] }).__atelierLint = issues
    if (issues.length > 0) {
      parent.postMessage({ type: 'atelier:lint', variantId, issues }, '*')
      for (const issue of issues) console.warn(`atelier: ${variantId} — ${issue}`)
    }
  }, [loaded, values])

  if (failure) {
    return (
      <pre style={{ margin: 0, padding: 24, whiteSpace: 'pre-wrap', ...styles }}>{failure}</pre>
    )
  }

  if (!loaded) return null

  const { Component: Variant } = loaded
  return (
    <Boundary>
      <Variant {...propsOf(loaded.controls, values)} />
    </Boundary>
  )
}

applyTheme(params.get('theme') ?? 'light')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Frame />
  </StrictMode>,
)
