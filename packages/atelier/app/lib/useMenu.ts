import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * One open menu at a time, closed by clicking elsewhere or pressing Escape.
 *
 * Escape is stopped from propagating while a menu is open, so dismissing a
 * dropdown does not also step you out of the screen you are on.
 *
 * **"Elsewhere" has to include the canvas, and the canvas is an iframe.** A
 * mousedown inside one is dispatched in that document and never reaches this
 * listener, so for as long as this hook only watched `mousedown` the one surface
 * filling most of the window was the one place a click could not dismiss a menu.
 * The window's own `blur` is what covers it: clicking into an iframe moves focus
 * to its window and blurs this one. It also fires on leaving the tab or the
 * application, and closing then is right for the same reason — a menu is a
 * question you are in the middle of, and you are no longer in the middle of it.
 */
export function useMenu() {
  const [open, setOpen] = useState<string | null>(null)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return undefined

    function onDown(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(null)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(null)
    }
    function onLeave() {
      setOpen(null)
    }

    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', onLeave)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', onLeave)
    }
  }, [open])

  const toggle = useCallback((id: string) => setOpen((cur) => (cur === id ? null : id)), [])
  const close = useCallback(() => setOpen(null), [])

  return { open, toggle, close, ref }
}
