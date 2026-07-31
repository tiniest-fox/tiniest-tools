/**
 * Text — *two lines to start, then as many as it takes.*
 *
 * A text knob is usually the words on screen, and the words are usually longer
 * than the panel is wide. A single-line field shows you forty characters of a
 * sentence you are trying to judge; a borderless one reads as the copy itself
 * and, when empty, is indistinguishable from a caption. This starts at two lines
 * so short values keep a steady rhythm, and grows rather than scrolling, so the
 * panel never hides a word you wrote. The cost is that a long value pushes
 * everything under it down the panel — which is honest, and occasionally
 * annoying.
 *
 * Settled in `.atelier/2026-07/tweak-inputs/v1/text.tsx`.
 */

import { useLayoutEffect, useRef } from 'react'

/**
 * Grow to fit, rather than scroll.
 *
 * `height: auto` first, so the box collapses before it is measured — without
 * that, `scrollHeight` can only ever report the height it already has, and the
 * field grows but never shrinks again when you delete.
 *
 * The border is added back on because this chrome is `border-box`, where a
 * height is the *outer* height and `scrollHeight` is not: assigning one to the
 * other leaves the field exactly its own border too short, which clips the last
 * line by a couple of pixels and quietly puts the scrollbar back that
 * `overflow: hidden` is hiding. The mockup had this and nobody caught it — a
 * sheet you are reading never has a value long enough to show it.
 */
function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = 'auto'
  const border = el.offsetHeight - el.clientHeight
  el.style.height = `${el.scrollHeight + border}px`
}

export function Paper({
  value,
  placeholder,
  onChange,
}: {
  value: string
  placeholder?: string
  onChange: (next: string) => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // On the value rather than on input: Reset and a shared link both change the
  // text without anyone typing, and a field left at yesterday's height would
  // either clip the new value or hold a gap where the old one was.
  useLayoutEffect(() => autosize(ref.current), [value])

  return (
    <textarea
      className="at-paper"
      ref={ref}
      rows={2}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}
