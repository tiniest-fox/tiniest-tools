import { webcrypto } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { phrase } from '../lib/phrase.ts'
import { ATELIER } from '../lib/theme.ts'
import { tokensFor } from '@tiniestfox/kit/ui/theme'
import { MARK_HALF, MARK_PATH, MARK_RIGHT } from './mark.ts'

/**
 * How hard one guess is made to be.
 *
 * This is the only number standing between a round and whoever has the file,
 * because the guessing happens on their machine: there is no server to notice a
 * million attempts and no account to lock. Every other defence a hosted password
 * gets for free is absent here, so the cost per attempt is the whole of it.
 *
 * OWASP's current floor for PBKDF2-SHA256 is what it is set to. It reads as
 * extravagant for a design review and is not — it is paid once, by the person
 * unlocking, in the time it takes them to let go of the return key.
 */
const ITERATIONS = 600_000

/**
 * How long a machine may remember an export it has already been let into.
 *
 * A week, because the thing being optimised is a round under review — opened
 * several times across a few days by someone who has already proved they are
 * allowed to, and who will otherwise go and find the password again every time
 * and eventually keep it somewhere worse than this.
 *
 * Not configurable, and it should stay that way until something asks: a flag
 * here would be a number nobody has a basis to choose, on a feature whose whole
 * argument is that the reader already got in once.
 *
 * **The week runs from the unlock and is never extended by use.** Refreshing it
 * on every open is the easy reflex and it quietly removes the expiry: a file
 * opened most days would be remembered for as long as the habit lasts, which is
 * not what the checkbox says and not what anybody ticking it agreed to. Day
 * seven asks again whether you were there on day six or not.
 */
const KEEP_DAYS = 7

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
 * The gate is *in the file* rather than in front of it, which is the entire
 * point: every hosted equivalent — Netlify's site password, Cloudflare Access,
 * tiiny.host's toggle — is a paid tier, and none of them survive the file being
 * emailed, dropped on a disk or opened over `file://`, which is how an export
 * mostly travels. Sealing it moves the guarantee from wherever it happens to be
 * sitting into the artifact, so it holds everywhere the artifact does.
 *
 * What that costs is the thing to be honest about. The whole ciphertext is in
 * the reader's hands, so guesses are unlimited and free; the password is the
 * only secret and there is no revoking it short of exporting again. That is a
 * gate against someone who should not stumble in, not a control on someone
 * determined to get past, and it is sized for the first.
 *
 * It comes out *smaller* than the export it seals, which is not a trick:
 * compressing before encrypting more than pays for base64 on the way out.
 */
export async function seal(html: string, password: string): Promise<string> {
  const salt = webcrypto.getRandomValues(new Uint8Array(16))
  const iv = webcrypto.getRandomValues(new Uint8Array(12))

  const base = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )

  const packed = gzipSync(Buffer.from(html, 'utf8'))
  const sealed = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed)

  return shell({
    salt: Buffer.from(salt).toString('base64'),
    iv: Buffer.from(iv).toString('base64'),
    payload: Buffer.from(sealed).toString('base64'),
  })
}

/**
 * The gate's face — *Frontispiece*, settled in
 * `.atelier/2026-08/export-gate/2026-08-05-v1`.
 *
 * The screen this replaced was a dark card with an indigo button, built from
 * colours nobody chose. atelier is warm paper and plum, light-first with a dark
 * mode, and it draws a lockup rather than a word. A reader arriving at a sealed
 * file has nothing else to recognise, so looking like the tool is the only job
 * this screen has besides taking a password.
 *
 * **Every string here is mono, and that is inherited rather than invented.** The
 * chrome reserves `--mono` for anything you act on rather than read — its own
 * primary button says so where it is defined — and a gate is nothing but a thing
 * to act on. Which is also what makes it free: the slab never applies, so no face
 * has to be carried past the lock, and the fallback stack is a system font
 * everywhere.
 *
 * The numbers are the chrome's at its 12px `--ui-size`: 11.04px for the button
 * and the word, 10.32px for the label, 0.08em of track. The mark is 30.8px with
 * the word at 0.552 of it and 0.4 of a gap, which are the header's own
 * proportions held as ratios so the lockup scales without drifting.
 *
 * The colours are the chrome's own, read from atelier's config through the kit, so
 * the gate cannot drift from the gallery it opens onto.
 *
 * Two things here are not the chrome's. The dark `--danger` is lifted, because
 * the chrome never re-solves it and #b3261e is 2.84:1 on the dark ground. And
 * the field takes a 6px corner rather than `--radius-field`'s 2px, which is the
 * one value the saved round moved off its default. The button stays square: the
 * chrome puts no radius on a button anywhere.
 */
const LIGHT = tokensFor(ATELIER, 'light')
const DARK = tokensFor(ATELIER, 'dark')

const LOOK = `<style>
      :root {
        color-scheme: light dark;
        --bg: ${LIGHT.ground}; --sunk: ${LIGHT.sunk}; --line: ${LIGHT.rule};
        --ink: ${LIGHT.ink}; --ink-dim: ${LIGHT.muted};
        --accent: ${LIGHT.accent}; --accent-hover: ${LIGHT.accentHover}; --accent-ink: ${LIGHT.onAccent};
        --danger: ${LIGHT.additions['danger']};
        --mark-solid: ${LIGHT.accent}; --mark-tint: ${LIGHT.additions['mark-tint']};
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: ${DARK.ground}; --sunk: ${DARK.sunk}; --line: ${DARK.rule};
          --ink: ${DARK.ink}; --ink-dim: ${DARK.muted};
          --accent: ${DARK.accent}; --accent-hover: ${DARK.accentHover}; --accent-ink: ${DARK.onAccent};
          /* Lifted. The chrome's own danger is under 3:1 on this ground. */
          --danger: #e4776a;
          /* The mark re-solves both halves on a dark ground rather than
             recolouring one: the solid half becomes the page's ink. */
          --mark-solid: ${DARK.ink}; --mark-tint: ${DARK.additions['mark-tint']};
        }
      }
      * { box-sizing: border-box }
      body {
        margin: 0; min-height: 100vh; display: grid; place-items: center;
        padding: 24px; background: var(--bg); color: var(--ink);
        font: 13px/1.4 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      }
      form {
        display: grid; gap: 16px; justify-items: center; text-align: center;
        width: min(320px, 100%);
      }
      .lock { display: inline-flex; align-items: center; gap: 12.3px }
      .lock b {
        font-size: 17px; font-weight: 600; letter-spacing: .08em;
        text-transform: uppercase; color: var(--ink);
      }
      .ask { display: grid; gap: 14px; width: 100% }
      input[type=password] {
        font: inherit; letter-spacing: .08em; padding: 10px 12px; width: 100%;
        color: var(--ink); background: var(--sunk);
        border: 1px solid var(--sunk); border-radius: 6px;
      }
      input[type=password]:focus { outline: none; border-color: var(--accent) }
      /* The one place a wrong password is visible besides the message: the field
         is what would be retyped, so it is what takes the mark. */
      form.bad input[type=password] { border-color: var(--danger) }
      label {
        display: flex; align-items: center; gap: 8px;
        font-size: 10.32px; letter-spacing: .08em; text-transform: uppercase;
        color: var(--ink-dim); cursor: pointer; user-select: none;
      }
      label input { width: auto; margin: 0; accent-color: var(--accent) }
      label[hidden] { display: none }
      .act { display: grid; gap: 6px }
      button {
        font: inherit; font-size: 11.04px; font-weight: 500;
        letter-spacing: .08em; text-transform: uppercase;
        padding: 11px 14px; width: 100%; cursor: pointer;
        color: var(--accent-ink); background: var(--accent);
        border: 1px solid transparent; border-radius: 0;
      }
      button:not(:disabled):hover { background: var(--accent-hover) }
      button:disabled { opacity: .6; cursor: default }
      /* Holds its height at rest, so a refusal cannot shove the button out from
         under the cursor about to press it again. */
      p { margin: 0; min-height: 1.4em; font-size: 12px; color: var(--ink-dim) }
      p.bad { color: var(--danger) }
    </style>`

/**
 * The lockup, drawn the way the header draws it.
 *
 * Two rects clipped to one even-odd path, so the wells and the thumb hole show
 * the ground behind them rather than being painted — which is why it carries two
 * inks and deliberately does not draw the third.
 *
 * `src/cli/mark.ts` is a second output of `scripts/icon.mjs` rather than an
 * import from `app/`: the two halves are separate TypeScript programs and
 * nothing crosses between them, so the gate gets its own copy from the same
 * generator. One source, no drift.
 */
const LOCKUP = `<span class="lock">
        <svg width="30.8" height="30.8" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <defs><clipPath id="m"><path d="${MARK_PATH}" clip-rule="evenodd" /></clipPath></defs>
          <g clip-path="url(#m)">
            <rect x="-60" y="-60" width="${String(MARK_HALF)}" height="220" fill="var(--mark-solid)" />
            <rect x="${String(MARK_RIGHT)}" y="-60" width="${String(MARK_HALF)}" height="220" fill="var(--mark-tint)" />
          </g>
        </svg>
        <b>atelier</b>
      </span>`

/**
 * Remembering a machine that has already been let in.
 *
 * **What is kept is the derived key, never the password.** They open this one
 * file equally, so the choice costs nothing — but a password is a thing people
 * reuse, and one sitting in a browser profile is a liability reaching further
 * than the round it was minted for. A raw AES key opens exactly this export and
 * nothing else, ever.
 *
 * Namespaced by the salt, which is fresh on every seal. That does two jobs: two
 * locked exports never read each other's entry — which matters because `file://`
 * pages may share one storage bucket — and re-exporting a round silently
 * invalidates the old memory rather than unlocking with a key that no longer
 * fits.
 *
 * Every access is wrapped, because storage is not a given: private modes and
 * some `file://` configurations throw on the property rather than reporting it
 * absent. A gate that cannot remember must still open.
 */
const VAULT_JS = `
        var VAULT = 'atelier:' + SALT
        var SHELF = (function () {
          try {
            // A scratch key, never the real one. Writing and deleting VAULT
            // itself to prove the store works would destroy the thing the store
            // was being checked for — silently, on every single load, because
            // this runs before anything reads it.
            var s = window.localStorage
            s.setItem(VAULT + ':?', '1')
            s.removeItem(VAULT + ':?')
            return s
          } catch (e) {
            return null
          }
        })()

        function recall() {
          if (!SHELF) return null
          try {
            var held = JSON.parse(SHELF.getItem(VAULT) || 'null')
            if (!held || !held.k || !(held.until > Date.now())) return forget()
            return held.k
          } catch (e) {
            return forget()
          }
        }

        function keep(k) {
          if (!SHELF) return
          try {
            SHELF.setItem(VAULT, JSON.stringify({ k: k, until: Date.now() + KEEP }))
          } catch (e) {
            // A full or refusing store is not worth a word to the reader: they
            // asked to be remembered, not to be told about quota.
          }
        }

        function forget() {
          if (SHELF) {
            try { SHELF.removeItem(VAULT) } catch (e) {}
          }
          return null
        }`

/** Turning the password into the key, and the key into the page. */
const CRYPTO_JS = `
        function bytes(s) {
          var raw = atob(s), out = new Uint8Array(raw.length)
          for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
          return out
        }

        function b64(buf) {
          var view = new Uint8Array(buf), s = ''
          for (var i = 0; i < view.length; i++) s += String.fromCharCode(view[i])
          return btoa(s)
        }

        // Extractable, because a key that cannot be serialised cannot be
        // remembered. Nothing is given up by it: anything able to read the
        // store can equally read the page once it is open.
        function derive(word) {
          return window.crypto.subtle
            .importKey('raw', new TextEncoder().encode(word), 'PBKDF2', false, ['deriveKey'])
            .then(function (base) {
              return window.crypto.subtle.deriveKey(
                { name: 'PBKDF2', salt: bytes(SALT), iterations: ROUNDS, hash: 'SHA-256' },
                base,
                { name: 'AES-GCM', length: 256 },
                true,
                ['decrypt']
              )
            })
        }

        function reuse(k) {
          return window.crypto.subtle.importKey(
            'raw', bytes(k), { name: 'AES-GCM' }, true, ['decrypt']
          )
        }

        // The tag is what answers *was that the password*, so this rejecting
        // means one thing and can be reported as one thing.
        function decrypt(key) {
          return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(IV) }, key, bytes(DATA))
        }

        function stash(key) {
          window.crypto.subtle.exportKey('raw', key).then(function (raw) { keep(b64(raw)) })
        }

        // Gzip on the way in, so the sealed file is smaller than the one it
        // seals; the browser undoes it with no library to ship. Written into
        // *this* document rather than swapped for a blob, so the address stays a
        // real URL the gallery can rewrite \`?p=\` and \`?d=\` into.
        function finish(plain) {
          var stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))
          return new Response(stream).text().then(function (html) {
            document.open()
            document.write(html)
            document.close()
          })
        }`

/**
 * The only code that runs before a password is right.
 *
 * Deliberately plain — no modules, no build step, nothing this repo's toolchain
 * touches on the way out. Whatever is wrong with a sealed file, it should never
 * be that the lock itself failed to parse somewhere the gallery would have been
 * fine; this is the one script with no second chance behind it.
 */
function gate({ salt, iv, payload }: { salt: string; iv: string; payload: string }): string {
  // Base64 cannot contain `<`, so the payload needs no escaping to sit in a
  // script — the one place in this file where a `</` guard would otherwise go.
  return `<script>
      (function () {
        var SALT = "${salt}", IV = "${iv}", DATA = "${payload}", ROUNDS = ${String(ITERATIONS)}
        var KEEP = ${String(KEEP_DAYS)} * 86400000
        var form = document.getElementById('gate')
        var pw = document.getElementById('pw')
        var go = document.getElementById('go')
        var say = document.getElementById('say')
        var box = document.getElementById('box')
        var hold = document.getElementById('hold')

        // The message and the field are marked together. A refusal names the one
        // thing that would be retyped, so the field carries it too rather than
        // leaving a red line beside a box that looks untouched.
        function tell(text, bad) {
          say.textContent = text
          say.className = bad ? 'bad' : ''
          form.className = bad ? 'bad' : ''
        }
        function ready(text, bad) { go.disabled = false; tell(text, bad) }

        // Not a permission the page can ask for: WebCrypto is absent outside a
        // secure context, so a plain-http host on anything but loopback cannot
        // run this at all. Better to say which of the two fixes applies than to
        // leave a prompt that would refuse every password ever typed into it.
        if (!window.crypto || !window.crypto.subtle) {
          pw.disabled = go.disabled = true
          tell('needs https, or open the file directly', true)
          return
        }
${CRYPTO_JS}
${VAULT_JS}

        // Offering to remember where nothing can be stored would be a promise
        // the page cannot keep, so the offer is withdrawn rather than ignored.
        if (!SHELF) hold.hidden = true

        function broke(err) { ready('right password, damaged file — ' + (err && err.name), true) }

        // Once a machine is remembered there is no screen left to press anything
        // on, so the way back has to be something you can type at the file.
        if (/forget/.test(location.search + location.hash)) {
          forget()
          tell('forgotten on this machine', false)
        } else {
          var held = recall()
          if (held !== null) {
            go.disabled = true
            tell('unlocking…', false)
            reuse(held)
              .then(function (key) { return decrypt(key).then(finish) })
              .catch(function (err) {
                // A key that no longer fits is not worth a word to the reader:
                // drop it and let them type the password as if nothing was
                // stored. It goes to the console all the same — this path is
                // indistinguishable from working correctly, so without a trace
                // a fault here is a fault nobody can ever be told about.
                console.debug('atelier: stored key rejected', err)
                forget()
                ready('', false)
              })
          }
        }

        form.addEventListener('submit', function (event) {
          event.preventDefault()
          if (go.disabled) return
          go.disabled = true
          tell('unlocking…', false)

          derive(pw.value)
            .then(function (key) {
              return decrypt(key).then(
                function (plain) {
                  // Past the tag, so the password was right and every remaining
                  // failure is this file being broken. Kept apart deliberately:
                  // a fault in the inflate reported as a bad password is a bug
                  // that can never be seen, because the reader would retype the
                  // one thing that was already correct.
                  if (box.checked) stash(key)
                  return finish(plain)
                },
                function () {
                  ready('that is not the password', true)
                  pw.select()
                }
              )
            })
            .catch(broke)
        })
      })()
    </script>`
}

/**
 * The document a stranger meets.
 *
 * It says `atelier` and nothing else — no study, no round, no claim, no count of
 * what is inside. Everything naming the work is under the encryption, and a
 * title reading *Checkout — v3, four designs* would hand back for free exactly
 * what the gate was put up to withhold. That extends to the tab and to anything
 * a link unfurler scrapes on the way past, which is why there is no `og:` here
 * and why the title is the tool's name rather than the round's.
 */
function shell(parts: { salt: string; iv: string; payload: string }): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>atelier</title>
    ${LOOK}
  </head>
  <body>
    <form id="gate">
      ${LOCKUP}
      <div class="ask">
        <input id="pw" type="password" autocomplete="off" autofocus placeholder="password" />
        <!-- Left, against the field's edge, though the page is centred: a
             checkbox centred with its label as a pair lands the box itself on
             no axis at all, which reads as a mistake rather than as symmetry. -->
        <label id="hold"><input id="box" type="checkbox" checked /> remember for a week</label>
        <!-- The action and what it answers are one pair, tighter than the
             column's own gap, or the message reads as the form trailing off. -->
        <div class="act">
          <button id="go" type="submit">Unlock</button>
          <p id="say"></p>
        </div>
      </div>
    </form>
    ${gate(parts)}
  </body>
</html>
`
}
