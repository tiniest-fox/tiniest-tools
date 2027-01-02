// # Pictures of designs, in the chrome
//
// Which designs have a picture that still depicts them, kept current while the page is open:
// the gallery takes them in the background, and an edit takes them away.
//
// The manifest says how things stood as the page loaded. After that a live gallery tells it
// over Vite's socket and a built one in the stream it already sends, so neither reloads the
// page, nor holds a connection of its own open. `src/lib/previews.ts` is the half that takes
// them.

import { useSyncExternalStore } from 'react'
import { studies, type ManifestStudy, type Picture } from 'virtual:atelier-manifest'
import { isObject } from '@tiniestfox/kit/json'
import { exported } from './exported'

export type { Picture }

/** Each design's picture, or null for one that has none. */
type Pictures = Record<string, Picture | null>

/** Every design's picture in a list of studies. */
export function picturesIn(list: readonly ManifestStudy[]): Pictures {
  const designs = list.flatMap(({ rounds }) => rounds).flatMap((round) => round.designs)
  return Object.fromEntries(designs.map(({ id, preview }) => [id, preview]))
}

let pictures = picturesIn(studies)
const listeners = new Set<() => void>()

/** Take what the server says of some designs, leaving the rest as they were. */
export function heardPictures(news: Pictures): void {
  const moved = Object.entries(news).filter(
    ([id, picture]) => pictures[id]?.version !== picture?.version,
  )
  if (moved.length === 0) return
  pictures = { ...pictures, ...Object.fromEntries(moved) }
  for (const listener of listeners) listener()
}

/** A picture off the wire, or null for anything else. */
function pictureFrom(raw: unknown): Picture | null {
  if (!isObject(raw)) return null
  const { version, page } = raw
  return typeof version === 'string' && typeof page === 'boolean' ? { version, page } : null
}

/** What both the page and the server call their messages about pictures. */
const PICTURES = 'atelier:pictures'

/** Listen to a live gallery's pictures. Nothing in a built one, whose stream carries them. */
export function startPictures(): void {
  const hot = import.meta.hot
  if (hot === undefined) return
  hot.on(PICTURES, (news: unknown) => {
    if (!isObject(news)) return
    heardPictures(
      Object.fromEntries(Object.entries(news).map(([id, raw]) => [id, pictureFrom(raw)])),
    )
  })
  // For any that landed between the manifest being written and this listening.
  hot.send(PICTURES)
}

/** A component's way of hearing that a picture moved. */
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The picture that depicts a design now, or null. */
export function usePicture(designId: string): Picture | null {
  return useSyncExternalStore(subscribe, () => pictures[designId] ?? null)
}

/** Where a picture is served. Its version is in the address, so a new one is asked for. */
export const pictureUrl = (designId: string, { version }: Picture): string =>
  `/__atelier/preview?${new URLSearchParams({ d: designId, v: version }).toString()}`

/**
 * Say that a round came on screen: its study is likely to be opened again, so the next start
 * prepares it, and its own pictures are taken again.
 */
export function tellOpened(round: string): void {
  if (exported !== null) return
  void fetch('/__atelier/opened', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ round }),
  }).catch(() => undefined)
}
