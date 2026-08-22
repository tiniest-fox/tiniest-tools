import { loaders } from 'virtual:atelier-manifest'
import { loadEntry } from './catalogue'
import { CATALOGUE } from './frameUrl'
import type { Controls, Meta, SpecimenDeclarations, Specimens } from './controls'

/**
 * Reading what a design declares, in a document that draws nothing.
 *
 * The chrome cannot lay a round out until it knows what each design declares —
 * the panel comes from `controls`, the cell's name and claim from `meta`, and
 * whether a design opens one frame or four from `specimens`. Only executing the
 * module answers that, and for a long time the chrome executed it itself.
 *
 * **Which meant the chrome wore whatever the design imported.** A module import
 * is an execution, and executing a design that pulls in a stylesheet injects that
 * stylesheet — into the gallery's own document, where a `:root` rule declaring
 * `--ink` repaints the tool in the host's palette. Found in a repo whose designs
 * import a game's `app.css`; invisible in atelier's own, where every round imports
 * the chrome's sheet and leaking it changes nothing. A design can dodge it by
 * importing the sheet `?inline` and rendering it, but a design importing a live
 * *component* cannot: that component's stylesheet is not the design's import to
 * make.
 *
 * So the execution happens here, one document per round, and the declarations come
 * back as data. Nothing this document loads can reach the chrome — not a
 * stylesheet, not a `document.body` written at module scope, not a font.
 *
 * It does not draw, and that is what separates it from the frames. Asking a frame
 * to announce its own declarations would mean opening one before knowing whether
 * one is what the design produces: a design exporting four specimens and no default
 * would be mounted, fail for want of anything to render, and only then say it was
 * four. The reader answers before anything is committed to.
 */

/** The ids this document was asked to read, or null — it is an ordinary frame. */
export function declaring(params: URLSearchParams): string[] | null {
  const asked = params.get('declare')
  if (asked === null) return null
  return asked.split(',').filter((id) => id !== '')
}

/**
 * The set minus the drawing. `render` is the only field the chrome has no use for
 * and the only one that could not travel, which is not a coincidence: what the
 * chrome does with a specimen set is lay it out, and laying out is the half that
 * is data.
 */
function stripped(specimens: Specimens | undefined): SpecimenDeclarations | undefined {
  if (specimens === undefined) return undefined
  const out: SpecimenDeclarations = {}
  for (const [key, { render: _render, ...declared }] of Object.entries(specimens)) {
    out[key] = declared
  }
  return out
}

function post(
  designId: string,
  controls: Controls,
  meta: Meta,
  specimens?: SpecimenDeclarations,
): void {
  const declaration = {
    type: 'atelier:declared',
    designId,
    controls,
    meta,
    ...(specimens === undefined ? {} : { specimens }),
  }
  try {
    parent.postMessage(declaration, '*')
  } catch {
    /*
     * A manifest is data by type — an option's value is a string or a bundle of
     * primitives — so this only fires for a design that cast its way past the
     * checker and put a component or a function in an option. Reported rather
     * than swallowed: the design would otherwise come up with no panel, no
     * specimens and nothing anywhere saying why, which is the exact shape of
     * failure `notes/2026-07/silent-failure.md` is about.
     */
    parent.postMessage(
      {
        type: 'atelier:lint',
        designId,
        issues: [
          'a control option holds something that cannot leave the design — a component ' +
            'or a function. Options carry names and strings; the panel could not be built.',
        ],
      },
      '*',
    )
  }
}

async function fromModule(id: string): Promise<void> {
  const load = loaders[id]
  if (load === undefined) return
  const mod = await load()
  post(
    id,
    (mod['controls'] ?? {}) as Controls,
    mod['meta'] ?? {},
    stripped(mod['specimens'] as Specimens | undefined),
  )
}

/**
 * A catalogue entry declares the same three things, assembled rather than exported —
 * which is why it goes down the same wire. It is the leakier of the two: an entry
 * is a component out of the host's own source, so its stylesheet is exactly the
 * kind a design has no say over.
 */
async function fromCatalogue(id: string): Promise<void> {
  const entry = await loadEntry(id.slice(CATALOGUE.length))
  post(id, entry.controls, entry.meta)
}

export function declareAll(ids: readonly string[]): void {
  for (const id of ids) {
    void (id.startsWith(CATALOGUE) ? fromCatalogue(id) : fromModule(id)).catch(() => {
      /*
       * Nothing. A design that will not import is a design whose own frame is
       * about to say so with a stack and a sentence out of the server — see
       * `explain` in `frame.tsx`. Reporting it from here as well would put two
       * errors on one broken cell, and this one knows less.
       */
    })
  }
}
