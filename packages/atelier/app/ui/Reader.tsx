import { readerUrl } from '../lib/frameUrl'

/**
 * The document that reads what a round declares, so the chrome does not have to.
 *
 * Nothing is drawn in it and nothing is drawn of it — it is here for the module
 * executions, which have to happen somewhere and must not happen in the chrome's
 * own document. `app/lib/declare.ts` is why; `app/lib/frameUrl.ts` is where its
 * address is built.
 *
 * Zero-sized rather than `display: none`, which is the same to a loader in every
 * browser this runs in and one fewer thing to be sure of.
 */
export function Reader({ ids }: { ids: readonly string[] }) {
  if (ids.length === 0) return null
  const src = readerUrl(ids)

  return (
    <iframe
      /*
       * The address is the work, so a new address is a new document — the same
       * promise `DesignFrame` makes and for the sharper version of the same
       * reason: in an export the ids are a fragment on a shared blob, and a
       * fragment-only change navigates nowhere at all. Without this, moving to a
       * second round would leave the first round's reader in place, having
       * already said everything it had to say.
       */
      key={src}
      title="atelier reader"
      src={src}
      aria-hidden
      tabIndex={-1}
      style={{ position: 'absolute', width: 0, height: 0, border: 0, visibility: 'hidden' }}
    />
  )
}
