import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import './toast.css'

/**
 * The one place anything says it finished.
 *
 * Every verb in the chrome used to need somewhere of its own to report — Save
 * had the panel's footer line, and the copy verbs borrowed it, which is why a
 * control anywhere else could not be added without first finding it a status
 * line. This is that place, once, for all of them: fixed to the window, above
 * every other layer, and owned by no component. A new verb costs a `say()` call.
 *
 * Deliberately not a queue. Two confirmations in a second are one thing that
 * happened twice, and a stack of them would be a log — which is a different
 * feature, and one nobody has asked for.
 */

export type Tone = 'done' | 'error'

type Say = (what: string, tone?: Tone) => void

const ToastContext = createContext<Say | null>(null)

/** How long a confirmation stays before it fades. */
const LINGER = 2500

export function useToast(): Say {
  const say = useContext(ToastContext)
  if (say === null) {
    throw new Error('useToast used outside <Toasts> — mount it once, at the app root')
  }
  return say
}

export function Toasts({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ what: string; tone: Tone } | null>(null)
  const [shown, setShown] = useState(false)
  const timers = useRef<number[]>([])

  const clear = () => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
  }

  const say = useCallback<Say>((what, tone = 'done') => {
    clear()
    setMessage({ what, tone })
    setShown(true)
    // Hide first, then drop the node a beat later, so the fade has something to
    // fade. Re-firing resets both, which is why the timers are cleared above.
    timers.current.push(
      window.setTimeout(() => setShown(false), LINGER),
      window.setTimeout(() => setMessage(null), LINGER + 300),
    )
  }, [])

  useEffect(() => clear, [])

  return (
    <ToastContext.Provider value={say}>
      {children}
      {message !== null && (
        /*
         * `role="status"` rather than `alert`: this reports something the user
         * just asked for, so it should be announced without interrupting what
         * they are doing next. Live region, so the text is read even though the
         * node was not there a moment ago.
         */
        <div
          className="at-toast"
          data-shown={shown || undefined}
          data-tone={message.tone === 'error' ? 'error' : undefined}
          role="status"
          aria-live="polite"
        >
          <Icon name={message.tone === 'error' ? 'close' : 'check'} size={13} />
          <span className="at-toast__what">{message.what}</span>
        </div>
      )}
    </ToastContext.Provider>
  )
}
