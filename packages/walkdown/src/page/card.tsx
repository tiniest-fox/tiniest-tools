import { useEffect, useRef, useState } from 'react'

/*
 * A card over the page, shown from a word under the pointer: a term's definition, or the
 * claim a reference opens. Fixed to the window rather than set inside the text, since the
 * word may sit in a table or a map's column, whose own scrolling would clip it; so it goes
 * when the page moves, and when anything else is pressed.
 */

export const CARD_W = 288

/** A phone, or any screen with no pointer that hovers: a tap has to do what hover does. */
export const touch = (): boolean => window.matchMedia('(hover: none), (max-width: 767px)').matches

export interface At {
  readonly left: number
  readonly top: number | null
  readonly bottom: number | null
}

/** Where the card draws: `left`, `top` and `bottom` of the window, for its `style`. */
export const placed = (at: At) => ({
  width: CARD_W,
  left: at.left,
  ...(at.top === null ? {} : { top: at.top }),
  ...(at.bottom === null ? {} : { bottom: at.bottom }),
})

/**
 * The card's place, and what moves it. `gap` is the space between the word and the card.
 * `card` is a selector matching the card, so a press inside it does not put it away.
 */
export function useCard<E extends HTMLElement>(gap: number, card: string) {
  const ref = useRef<E>(null)
  const [at, setAt] = useState<At | null>(null)
  const leaving = useRef<number | null>(null)

  const stay = () => {
    if (leaving.current !== null) window.clearTimeout(leaving.current)
    leaving.current = null
  }
  const show = () => {
    stay()
    // An inline link that wraps has a box per line: the card goes under the first.
    const r = ref.current?.getClientRects()[0] ?? ref.current?.getBoundingClientRect()
    if (r === undefined) return
    const left = Math.max(8, Math.min(r.left, window.innerWidth - CARD_W - 8))
    // Under the word, unless the word is low in the window, where the card would not fit.
    const low = r.bottom > window.innerHeight * 0.6
    setAt({
      left,
      top: low ? null : r.bottom + gap,
      bottom: low ? window.innerHeight - r.top + gap : null,
    })
  }
  // A moment's grace, so the pointer can cross from the word to the card.
  const hide = () => {
    stay()
    leaving.current = window.setTimeout(() => setAt(null), 120)
  }
  const close = () => setAt(null)

  useEffect(() => {
    if (at === null) return undefined
    const away = (e: PointerEvent) => {
      const target = e.target
      if (!(target instanceof Node)) return
      if (ref.current?.contains(target) === true) return
      if (target instanceof Element && target.closest(card) !== null) return
      close()
    }
    window.addEventListener('scroll', close, { passive: true, capture: true })
    document.addEventListener('pointerdown', away)
    return () => {
      window.removeEventListener('scroll', close, { capture: true })
      document.removeEventListener('pointerdown', away)
    }
  }, [at, card])
  useEffect(() => stay, [])

  return { ref, at, show, hide, stay, close }
}
