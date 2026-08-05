import { webcrypto } from 'node:crypto'
import { gzipSync } from 'node:zlib'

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

/** Crockford's alphabet: no `I`, `L`, `O` or `U`, so nothing reads as something else. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/**
 * A password to hand out with the link.
 *
 * Generated rather than asked for, because a typed one is the failure: the
 * attack this has to survive is somebody running a wordlist against the file at
 * their leisure, and `design123` does not survive it however many iterations sit
 * on top. Sixty bits does, and stays short enough to read down a phone.
 *
 * Grouped into fours for the same reason a card number is — it is going to be
 * read aloud at least once.
 */
export function makePassword(): string {
  const bytes = webcrypto.getRandomValues(new Uint8Array(12))
  // 256 is a whole number of alphabets, so the low five bits are unbiased and
  // there is nothing to reject and redraw.
  const chars = Array.from(bytes, (b) => ALPHABET[b & 31] ?? '0').join('')
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`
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
 * Enough of a face to look deliberate, and no font to wait for.
 *
 * A gate that depends on a typeface arriving is a gate that fails open on a
 * plane — and the chrome's own faces are inside the encryption, unreachable
 * until after the thing this screen is guarding. So the type here is whatever
 * the machine already has.
 */
const LOOK = `<style>
      :root { color-scheme: dark }
      * { box-sizing: border-box }
      body {
        margin: 0; min-height: 100vh; display: grid; place-items: center;
        background: #0e0e11; color: #e8e8ea; gap: 0;
        font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }
      form { display: grid; gap: 10px; width: min(320px, calc(100vw - 48px)) }
      h1 {
        margin: 0 0 6px; font-size: 13px; font-weight: 600; letter-spacing: .18em;
        text-transform: uppercase; color: #9b9ba4;
      }
      input {
        font: inherit; letter-spacing: .08em; padding: 10px 12px; width: 100%;
        color: #e8e8ea; background: #17171c; border: 1px solid #2c2c34; border-radius: 6px;
      }
      input:focus { outline: none; border-color: #5b5bd6 }
      button {
        font: inherit; padding: 10px 12px; border: 0; border-radius: 6px; cursor: pointer;
        color: #fff; background: #5b5bd6;
      }
      button:disabled { opacity: .6; cursor: default }
      p { margin: 0; min-height: 1.5em; color: #8a8a93 }
      p.bad { color: #e5786d }
    </style>`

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
        var form = document.getElementById('gate')
        var pw = document.getElementById('pw')
        var go = document.getElementById('go')
        var say = document.getElementById('say')

        function tell(text, bad) { say.textContent = text; say.className = bad ? 'bad' : '' }

        // Not a permission the page can ask for: WebCrypto is absent outside a
        // secure context, so a plain-http host on anything but loopback cannot
        // run this at all. Better to say which of the two fixes applies than to
        // leave a prompt that would refuse every password ever typed into it.
        if (!window.crypto || !window.crypto.subtle) {
          pw.disabled = go.disabled = true
          tell('needs https, or open the file directly', true)
          return
        }

        function bytes(b64) {
          var raw = atob(b64), out = new Uint8Array(raw.length)
          for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
          return out
        }

        // Everything that can fail *because the password was wrong*, and nothing
        // else. AES-GCM's tag is what answers the question, so this rejecting
        // means one thing and can be reported as one thing.
        function open(word) {
          return window.crypto.subtle
            .importKey('raw', new TextEncoder().encode(word), 'PBKDF2', false, ['deriveKey'])
            .then(function (base) {
              return window.crypto.subtle.deriveKey(
                { name: 'PBKDF2', salt: bytes(SALT), iterations: ROUNDS, hash: 'SHA-256' },
                base,
                { name: 'AES-GCM', length: 256 },
                false,
                ['decrypt']
              )
            })
            .then(function (key) {
              return window.crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: bytes(IV) }, key, bytes(DATA)
              )
            })
        }

        // Gzip on the way in, so the sealed file is smaller than the one it
        // seals; the browser undoes it with no library to ship.
        function inflate(plain) {
          var stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))
          return new Response(stream).text()
        }

        form.addEventListener('submit', function (event) {
          event.preventDefault()
          if (go.disabled) return
          go.disabled = true
          tell('unlocking…', false)

          open(pw.value)
            .then(
              function (plain) {
                // Past the tag, so the password was right and every remaining
                // failure is this file being broken. Kept apart deliberately: a
                // fault in the inflate reported as a bad password is a bug that
                // can never be seen, because the reader would retype the one
                // thing that was already correct.
                return inflate(plain).then(function (html) {
                  // Written into *this* document rather than swapped for a blob,
                  // so the address stays a real URL the gallery can rewrite
                  // \`?p=\` and \`?d=\` into. A blob costs the chrome its
                  // addressability.
                  document.open()
                  document.write(html)
                  document.close()
                })
              },
              function () {
                go.disabled = false
                tell('that is not the password', true)
                pw.select()
              }
            )
            .catch(function (err) {
              go.disabled = false
              tell('right password, damaged file — ' + (err && err.name), true)
            })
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
      <h1>atelier</h1>
      <input id="pw" type="password" autocomplete="off" autofocus placeholder="password" />
      <button id="go" type="submit">Unlock</button>
      <p id="say"></p>
    </form>
    ${gate(parts)}
  </body>
</html>
`
}
