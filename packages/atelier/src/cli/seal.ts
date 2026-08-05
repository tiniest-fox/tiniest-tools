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
      label {
        display: flex; align-items: center; gap: 8px; color: #8a8a93;
        cursor: pointer; user-select: none;
      }
      label input { width: auto; accent-color: #5b5bd6; margin: 0 }
      label[hidden] { display: none }
    </style>`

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

        function tell(text, bad) { say.textContent = text; say.className = bad ? 'bad' : '' }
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
      <h1>atelier</h1>
      <input id="pw" type="password" autocomplete="off" autofocus placeholder="password" />
      <label id="hold"><input id="box" type="checkbox" checked /> remember for a week</label>
      <button id="go" type="submit">Unlock</button>
      <p id="say"></p>
    </form>
    ${gate(parts)}
  </body>
</html>
`
}
