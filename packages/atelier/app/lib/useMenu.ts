import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * One open menu at a time, closed by clicking elsewhere or pressing Escape.
 *
 * Escape is stopped from propagating while a menu is open, so dismissing a
 * dropdown does not also step you out of the screen you are on.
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

    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const toggle = useCallback((id: string) => setOpen((cur) => (cur === id ? null : id)), [])
  const close = useCallback(() => setOpen(null), [])

  return { open, toggle, close, ref }
}
