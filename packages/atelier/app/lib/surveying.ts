// # A catalogue still being surveyed
//
// The live dev server opens before it has read the host's components, so a page can load
// with no catalogue. This is how that page gets one: it asks the server over Vite's socket,
// and loads again when the survey has finished. See `serveCatalogue` in `src/vite/plugin.ts`.

import { surveying } from 'virtual:atelier-manifest'

/** Load this page again once there is a catalogue, when it was served before there was. */
export function awaitCatalogue(): void {
  const hot = import.meta.hot
  if (!surveying || hot === undefined) return
  hot.on('atelier:surveyed', () => location.reload())
  // Held by Vite's client until the socket is open, so this cannot be sent too early.
  hot.send('atelier:surveying')
}
