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
export function frameUrl(designId: string, specimen: string | null): string {
  const params = new URLSearchParams({ d: designId })
  if (specimen !== null) params.set('i', specimen)

  const doc = (window as { __atelierFrameDoc?: unknown }).__atelierFrameDoc
  return typeof doc === 'string'
    ? `${doc}#${params.toString()}`
    : `/frame.html?${params.toString()}`
}
