/**
 * Where a design frame's document lives, which is the one thing that differs
 * between the gallery and an export.
 *
 * On the dev server it is `/frame.html`, served beside the chrome and told which
 * design to draw by its query string. `atelier export` has no server: it builds
 * that same document into the single HTML file it emits, hands it to the runtime
 * as a `blob:` URL, and every frame in the document shares that one URL.
 *
 * **Which is why the parameters move to the fragment.** A blob's content is fixed
 * at the moment it is created, so a query string cannot vary per frame without a
 * blob per frame. A fragment can, and it is the only part of the URL that may —
 * so the frames share one blob and are told apart by what follows the `#`.
 * `app/frame.tsx` reads the query string, falling back to the fragment, and is
 * otherwise unchanged.
 *
 * A global rather than a prop because the answer is a property of *how this
 * bundle was built*, not of any component — nothing between the entry point and
 * `DesignFrame` has an opinion about it, and threading it through would put the
 * question in five signatures that do not care.
 */
/**
 * A catalogue entry rather than a design, marked at the one place both are strings.
 *
 * Both ids contain slashes — `2026-08/study/v1/design` and
 * `client/src/components/Chip` — so nothing about their shape tells them apart, and a
 * chrome that guessed would be wrong the first time a repo had a `2026-08` directory.
 * The prefix is added by whatever knows which it is holding and stripped here.
 */
export const CATALOGUE = 'cat:'

function address(params: URLSearchParams): string {
  const doc = (window as { __atelierFrameDoc?: unknown }).__atelierFrameDoc
  return typeof doc === 'string'
    ? `${doc}#${params.toString()}`
    : `/frame.html?${params.toString()}`
}

/**
 * `preview` marks a frame nobody operates — a card or a grid cell — so it keeps
 * its scrolling to itself; `app/lib/contain.ts` is why. In the address rather than
 * a message because a design scrolls as it mounts, before any message could land.
 */
export function frameUrl(designId: string, specimen: string | null, preview: boolean): string {
  const params = designId.startsWith(CATALOGUE)
    ? new URLSearchParams({ cat: designId.slice(CATALOGUE.length) })
    : new URLSearchParams({ d: designId })
  if (specimen !== null) params.set('i', specimen)
  if (preview) params.set('preview', '')
  return address(params)
}

/**
 * The reader: this same document, asked for declarations instead of a picture.
 *
 * The chrome needs a design's `controls`, `meta` and `specimens` before it can lay
 * anything out — how many frames a design opens is read off its specimen set — and
 * the only way to know them is to execute the module. Doing that in the chrome's
 * own document means wearing whatever the design imports: a host component carries
 * its stylesheet through the import graph, and a `:root` rule in it repaints the
 * tool. So the execution happens here instead, in a document with nothing in it,
 * and the declarations come back over `postMessage`.
 *
 * `frame.html` rather than a document of its own, because `atelier export` inlines
 * exactly two of these and hands the frame out as one shared blob — a third entry
 * would be a third build and a second blob for a page that draws nothing.
 *
 * Ids travel in the address rather than in a message, so the reader needs no
 * handshake to know its work: it is one document per round and it starts on load.
 */
export function readerUrl(ids: readonly string[]): string {
  return address(new URLSearchParams({ declare: ids.join(',') }))
}
