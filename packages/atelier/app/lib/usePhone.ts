import { useSyncExternalStore } from 'react'

/**
 * Narrower than this, the chrome is the phone shell rather than the desk.
 *
 * 640 because every phone held upright is under it and every tablet is over it: the
 * phone shell was drawn at 390 and the desk is the only layout anyone has looked at a
 * tablet in. The width is the whole test — a desk window dragged narrow switches too,
 * because what decides the layout is the room there is, not the device it is on.
 * Settled in `.atelier/2026-10/shell-mobile/`.
 */
export const PHONE_QUERY = '(max-width: 639.98px)'

function subscribe(changed: () => void): () => void {
  const query = matchMedia(PHONE_QUERY)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

const snapshot = (): boolean => matchMedia(PHONE_QUERY).matches

/** Whether the window is phone-width now, and a re-render whenever that changes. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, snapshot)
}
