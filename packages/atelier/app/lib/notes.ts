import { exported } from './exported'
import { isObject } from '@tiniestfox/kit/json'
import type { Anchor } from './pin'

/*
 * The round's record, as the chrome sees it.
 *
 * `notes.md` used to be write-only from this side: the user put words into a file
 * they could not read back in the tool, and the only reader was `atelier brief` —
 * that is, the agent. This is the other half of that, and it is what turns the file
 * from a sink into a surface.
 *
 * The machine parts of a note — where its pin was left, whether anyone has dealt
 * with it — do not live in the line. `src/lib/notes.ts` keeps them in a sibling
 * keyed to the same index, which is how a note got a state without `notes.md`
 * giving up being append-only prose.
 */

export type Note = {
  /** Its line number in the file. Stable, because the file only ever grows. */
  index: number
  day: string | null
  text: string
  /** Dealt with, by whom and when. Null while it is still asking for something. */
  addressed: { by: 'you' | 'agent'; day: string } | null
  /** Present for a note that was a pin. What puts a marker back on the design. */
  anchor: Anchor | null
  /** Which design and specimen the pin was left on. Null for a note with no position. */
  pinnedOn: string | null
  specimen: string | null
}

/** One note off the wire, or null for something else. */
export function parseNote(value: unknown): Note | null {
  if (!isObject(value)) return null
  const index = value['index']
  const text = value['text']
  if (typeof index !== 'number' || typeof text !== 'string') return null

  const addressed = value['addressed']
  return {
    index,
    text,
    day: typeof value['day'] === 'string' ? value['day'] : null,
    addressed:
      isObject(addressed) && typeof addressed['day'] === 'string'
        ? { by: addressed['by'] === 'agent' ? 'agent' : 'you', day: addressed['day'] }
        : null,
    // Checked as far as being an object. `placeAnchor` refuses a path that leads
    // nowhere rather than trusting the shape, so a malformed one reads as an orphan
    // — which is the honest answer for an anchor nobody can follow.
    anchor: isObject(value['anchor']) ? (value['anchor'] as unknown as Anchor) : null,
    pinnedOn: typeof value['pinnedOn'] === 'string' ? value['pinnedOn'] : null,
    specimen: typeof value['specimen'] === 'string' ? value['specimen'] : null,
  }
}

/**
 * Every note on the round holding this design.
 *
 * Per round rather than per design, because that is what the file is — so the panel
 * in focus shows lines about designs you are not looking at, and that is correct: a
 * round's record is the round's. Only the *markers* are filtered to the design on
 * screen, because only they have somewhere to be.
 */
export async function fetchNotes(designId: string): Promise<Note[]> {
  /*
   * An export has no server to ask, and the notes were baked in at build time —
   * the same fallback `loadValues` makes for saved values, and for the same reason:
   * the reader may never have run atelier and there is nothing local to read.
   * Read-only, because there is nowhere to write a mark back to.
   */
  if (exported !== null) {
    return exported.notes.map((note) => ({
      index: note.index,
      day: note.day,
      text: note.text,
      addressed: note.addressed,
      anchor: null,
      pinnedOn: null,
      specimen: null,
    }))
  }

  const res = await fetch('/__atelier/notes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ designId }),
  })
  const body: unknown = await res.json()
  if (!isObject(body) || body['ok'] !== true || !Array.isArray(body['notes'])) return []
  return body['notes'].map(parseNote).filter((note): note is Note => note !== null)
}

/**
 * Mark a note dealt with, or put it back.
 *
 * `by` is always `you` from here — the chrome is the user's hands. An agent marking
 * its own work posts `agent`, and the two are told apart on screen because an
 * agent's tick is a claim you may want to check where yours is a fact.
 */
export async function markAddressed(
  designId: string,
  index: number,
  addressed: boolean,
): Promise<boolean> {
  try {
    const res = await fetch('/__atelier/addressed', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ designId, index, addressed, by: 'you' }),
    })
    const body: unknown = await res.json()
    return isObject(body) && body['ok'] === true
  } catch {
    /* no dev server — an export has no round to write into */
    return false
  }
}
