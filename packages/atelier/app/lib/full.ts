/**
 * The expanded view's address — `?full`, one parameter with three states.
 *
 * Absent is not expanded. Present and empty is the whole thing on screen: a page, a
 * design's sheet, a catalogue entry. Present with a specimen's key is that specimen
 * alone. The same trick `?cat=` plays, and for the same reason: expanded is a mode of
 * the screens that exist rather than a screen, so it needs no second flag saying which.
 *
 * **A phone reads the key differently**, because it shows a specimen sheet one specimen at
 * a time whether or not it is expanded: there the key is only which one. So expanding on a
 * phone adds `?bare`, and `isExpanded` says what the two together mean at each width. A
 * link expanded at a desk still opens a sheet on the specimen it names.
 *
 * Kept free of the DOM and the manifest so the rules can be tested without a browser.
 */

/** The keys the chrome acts on wherever the pointer is, a frame's document included. */
export const RELAYED_KEYS = ['Escape', 'ArrowLeft', 'ArrowRight'] as const
export type RelayedKey = (typeof RELAYED_KEYS)[number]

export function isRelayedKey(key: unknown): key is RelayedKey {
  return RELAYED_KEYS.some((one) => one === key)
}

/**
 * What `full` should be once the specimens on screen are known.
 *
 * `keys` is null while they are not — a design's specimens arrive with its
 * declaration, a beat after mount — and judging then would reject every valid key,
 * so the value stands until there is something to judge it against. After that, a key
 * naming no specimen becomes the whole sheet rather than not expanded: a specimen
 * renamed since the link was saved should not strand it.
 */
export function settleFull(full: string | null, keys: readonly string[] | null): string | null {
  if (full === null || full === '' || keys === null) return full
  return keys.includes(full) ? full : ''
}

/**
 * Whether what is on screen has the window to itself.
 *
 * `sheet` is whether it is a specimen sheet, or could yet turn out to be one.
 */
export function isExpanded(
  full: string | null,
  { phone, bare, sheet }: { phone: boolean; bare: boolean; sheet: boolean },
): boolean {
  return full !== null && (!phone || bare || !sheet)
}

/** The sibling `by` places along from `at`, wrapping at both ends the way designs do. */
export function stepKey(keys: readonly string[], at: string, by: number): string {
  const index = keys.indexOf(at)
  if (index === -1 || keys.length === 0) return at
  return keys[(((index + by) % keys.length) + keys.length) % keys.length] ?? at
}
