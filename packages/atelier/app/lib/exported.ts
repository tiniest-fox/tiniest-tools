import { isRecord } from './json'
import type { Values } from './controls'

/**
 * What this bundle is, when it is not the gallery.
 *
 * Null under `atelier dev`. An object in a file written by `atelier export`,
 * where two things are true that are not true anywhere else: there is no server
 * to save to, and the reader may never have run atelier at all.
 *
 * **`values` is the part that matters.** The gallery keeps live knob state in
 * `localStorage`, which is the right place for it — it is per-machine, per-reader
 * scratch. An exported file opened on someone else's machine finds that store
 * empty and would draw every design at its declared defaults, which is a picture
 * of a design nobody chose. So the export bakes `saved/<design>.json` in and
 * `loadValues` falls back to it: the reader lands on the state that was settled,
 * and their own tweaking (in `--tweakable`) still writes over the top locally.
 *
 * `tweakable` decides whether the panel is offered at all. The default is the
 * record — a document that says what was decided — and the flag opts into the
 * explorable version.
 */
export type Exported = { tweakable: boolean; values: Record<string, Values> }

function read(): Exported | null {
  const raw = (window as { __atelierExport?: unknown }).__atelierExport
  if (!isRecord(raw)) return null

  const values: Record<string, Values> = {}
  const bag = raw['values']
  if (isRecord(bag)) {
    for (const [id, entry] of Object.entries(bag)) {
      if (isRecord(entry)) values[id] = entry as Values
    }
  }

  return { tweakable: raw['tweakable'] === true, values }
}

/*
 * Read once, at module load. The boot script the export prepends runs before
 * this module — both are `type="module"` in document order — and nothing writes
 * the global afterwards, so re-reading per call would only invite the idea that
 * it could change.
 */
export const exported: Exported | null = read()
