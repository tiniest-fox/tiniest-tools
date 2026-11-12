import fs from 'node:fs'
import path from 'node:path'
import { seal as sealText } from '@tiniestfox/kit/seal'
import type { Sealed } from '@tiniestfox/kit/ui/sealed'
import { FONT_FILES } from '@tiniestfox/kit/ui/fonts'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { themeCss } from '@tiniestfox/kit/ui/theme'
import { transformWithEsbuild } from 'vite'
import { phrase } from '../lib/phrase.ts'
import { KIT_ROOT } from '../lib/paths.ts'
import { ATELIER } from '../lib/theme.ts'
import { FAVICON, MARK_HALF, MARK_PATH, MARK_RIGHT } from '../lib/mark.ts'

/**
 * How many words a generated password is.
 *
 * Four, which is 51.7 bits — about 3,600 GPU-years at the rate 600k iterations
 * allows, against the median guess. Three would be 38.8 and fall in an
 * afternoon, which is the whole reason this is a named constant with an
 * argument attached rather than a number inline.
 *
 * The bar is not "unbreakable". It is that guessing costs more than asking
 * somebody for the link, and four words clears that by a wide margin.
 */
const PASSWORD_WORDS = 4

/**
 * A password to hand out with the link.
 *
 * Generated rather than asked for, because a typed one is the failure: the
 * attack this survives or does not is somebody running a wordlist against the
 * file at their leisure, and `design123` does not survive it however many
 * iterations sit on top.
 *
 * Words rather than characters because of what happens to it next — it gets
 * pasted under a link, read down a phone, typed back with a letter wrong. The
 * list is chosen so every word is told apart by its first three letters, which
 * is what makes that last one recoverable.
 */
export function makePassword(): string {
  return phrase(PASSWORD_WORDS)
}

/**
 * The export, encrypted, behind a prompt that ships with it.
 *
 * The whole document is sealed, not a part of it: atelier's export is a gallery
 * whose every script and stylesheet names the work, so nothing of it is safe to
 * leave readable. The format and the gate are the kit's, shared with walkdown;
 * what is atelier's is the shell around them — the theme, the lockup, and that
 * unlocking writes the plaintext over this document.
 */
export async function seal(html: string, password: string): Promise<string> {
  const [sealed, script] = await Promise.all([sealText(html, password), gateScript()])
  return shell(sealed, script)
}

/**
 * The kit's gate, as one classic script.
 *
 * Read from wherever the kit is — its source in a checkout, what `kit-vendor`
 * compiled into `dist/kit/` in a published package — and turned into an IIFE by
 * the esbuild Vite already carries, so the shell needs no build step and the gate
 * is one file in both. A classic script rather than a module, because the lock
 * is the one script with no second chance behind it: nothing it needs may be
 * something the page has to go and find.
 */
async function gateScript(): Promise<string> {
  const file = ['gate.ts', 'gate.js']
    .map((name) => path.join(KIT_ROOT, 'ui', name))
    .find((candidate) => fs.existsSync(candidate))
  if (file === undefined) throw new Error(`the kit's gate is not under ${KIT_ROOT}/ui`)
  const { code } = await transformWithEsbuild(fs.readFileSync(file, 'utf8'), file, {
    loader: file.endsWith('.ts') ? 'ts' : 'js',
    format: 'iife',
    globalName: 'tfGate',
    target: 'es2022',
    minify: true,
  })
  return code
}

/**
 * The mono face the gate is set in, carried in the file.
 *
 * The gate is the kit's and is set in the kit's mono, and a sealed file opens
 * with nothing around it to load a face from. Only the two weights the gate sets
 * — the field and the button; the name's 600 is drawn from the 500 — which is
 * about as much again as a small round, and paid once per file.
 */
function monoFaces(): string {
  return FONT_FILES.filter((f) => f.family === 'Monaspace Neon')
    .map(({ family, style, weight, url }) => {
      const data = fs.readFileSync(url).toString('base64')
      return `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${data}) format('woff2')}`
    })
    .join('\n')
}

/**
 * atelier's colours for the gate, from its config through the kit, so the gate
 * cannot drift from the gallery it opens onto. The mark re-solves both halves on
 * a dark ground rather than recolouring one: the solid half becomes the ink.
 */
const LOOK = `<style>
      ${themeCss(ATELIER)}
      :root { color-scheme: light dark; --atelier-mark-solid: var(--tf-color-accent) }
      @media (prefers-color-scheme: dark) {
        :root { --atelier-mark-solid: var(--tf-color-ink) }
      }
      body { margin: 0; background: var(--tf-color-ground) }
    </style>`

/**
 * The lockup's mark, drawn the way the header draws it.
 *
 * Two rects clipped to one even-odd path, so the wells and the thumb hole show
 * the ground behind them rather than being painted — which is why it carries two
 * inks and deliberately does not draw the third.
 *
 * `src/lib/mark.ts` is a second output of `scripts/icon.mjs` rather than an
 * import from `app/`: the two halves are separate TypeScript programs and
 * nothing crosses between them, so the gate gets its own copy from the same
 * generator. One source, no drift.
 */
const MARK = `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs><clipPath id="m"><path d="${MARK_PATH}" clip-rule="evenodd" /></clipPath></defs><g clip-path="url(#m)"><rect x="-60" y="-60" width="${String(MARK_HALF)}" height="220" fill="var(--atelier-mark-solid)" /><rect x="${String(MARK_RIGHT)}" y="-60" width="${String(MARK_HALF)}" height="220" fill="var(--tf-color-mark-tint)" /></g></svg>`

/**
 * The document a stranger meets.
 *
 * It says `atelier` and nothing else — no study, no round, no claim, no count of
 * what is inside. Everything naming the work is under the encryption, and a
 * title reading *Checkout — v3, four designs* would hand back for free exactly
 * what the gate was put up to withhold. That extends to the tab and to anything
 * a link unfurler scrapes on the way past, which is why there is no `og:` here
 * and why the title is the tool's name rather than the round's.
 * The tab's icon is atelier's favicon for the same reason: it names the tool,
 * as the title does, and nothing about the work.
 *
 * Unlocking writes the export into *this* document rather than swapping it for a
 * blob, so the address stays a real URL the gallery can rewrite `?p=` and `?d=`
 * into.
 */
function shell(sealed: Sealed, script: string): string {
  // Base64 cannot contain `<`, so the payload needs no escaping to sit in a
  // script; the gate's own source is guarded like any inlined bundle.
  const gate = script.replaceAll('</script', '<\\/script')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>atelier</title>
    ${faviconLink(FAVICON)}
    <style>${monoFaces()}</style>
    ${LOOK}
  </head>
  <body>
    <script>${gate}</script>
    <script>
      tfGate.gate({
        sealed: ${JSON.stringify(sealed)},
        name: 'atelier',
        mark: ${JSON.stringify(MARK)},
        vault: 'atelier',
        open: function (html) {
          document.open()
          document.write(html)
          document.close()
        },
      })
    </script>
  </body>
</html>
`
}
