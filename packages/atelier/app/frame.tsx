import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { loaders } from 'virtual:atelier-manifest'
import { cssVariables, reconcile, type Controls, type Values } from './lib/controls'
import { decodeValues } from './lib/state'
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

function applyVars(vars: Record<string, string>) {
  const root = document.documentElement
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    parent.postMessage({ type: 'atelier:error', variantId, message: error.message }, '*')
  }

  render() {
    if (this.state.error) {
      return (
        <pre
          style={{
            margin: 0,
            padding: 24,
            font: '12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace',
            color: '#b91c1c',
            background: '#fef2f2',
            whiteSpace: 'pre-wrap',
          }}
        >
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
        parent.postMessage({ type: 'atelier:error', variantId, message: err.message }, '*')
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
    applyVars(cssVariables(loaded.controls, values))
    // Signals to `atelier shot` that the variant has painted with real values.
    document.documentElement.setAttribute('data-atelier-ready', 'true')
  }, [loaded, values])

  if (failure) {
    return (
      <pre
        style={{
          margin: 0,
          padding: 24,
          font: '12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace',
          color: '#b91c1c',
          background: '#fef2f2',
          whiteSpace: 'pre-wrap',
        }}
      >
        {failure}
      </pre>
    )
  }

  if (!loaded) return null

  const { Component: Variant } = loaded
  return (
    <Boundary>
      <Variant {...values} />
    </Boundary>
  )
}

applyTheme(params.get('theme') ?? 'light')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Frame />
  </StrictMode>,
)
