import type { Sealed } from './sealed.ts'

/*
 * The gate every tool's sealed page opens behind: the tool's lockup, a password field, an
 * offer to remember this machine, Unlock, and one line saying what happened. Settled as
 * *Frontispiece* in `.atelier/2026-09/sealed-gate/2026-09-29-final/`, which is walkdown's
 * theme; atelier's is the same layout in its own config.
 *
 * It opens what `seal.ts` writes and hands the plaintext to the tool, which decides what
 * unlocking means: atelier writes it over the document, walkdown mounts its page on it.
 *
 * Browser-only, and it imports nothing at runtime — no framework, no module it would have
 * to find — so walkdown's bundler and atelier's shell, a string written in Node, can both
 * take it as it is. Checked under the DOM lib by `tsconfig.dom.json`.
 *
 * Its colours and face are the kit's `--tf-*` properties, which the page it runs in has set
 * from the tool's config; it reads only shared ones, so it looks like whichever tool it is
 * in without knowing which. A refusal is the shared breaking hue's text shade, the one red
 * the kit solves for both schemes.
 *
 * **It says nothing about the password.** Not what it is, not where to find it, not a
 * hint: whatever it named would be the first thing a stranger tried.
 */

export interface GateOptions {
  readonly sealed: Sealed
  /** The tool's name, set beside its mark. */
  readonly name: string
  /** The tool's mark, as SVG markup; the gate sizes it. */
  readonly mark: string
  /** What remembered keys are filed under, so two tools' pages never read each other's. */
  readonly vault: string
  /**
   * What unlocking means, given the plaintext. A throw here is reported as a damaged file,
   * since the password was already right by the time it is called.
   */
  readonly open: (plain: string) => void | Promise<void>
}

/**
 * How long a machine may remember a page it has already been let into.
 *
 * A week, because the thing being optimised is a page under review — opened several times
 * across a few days by someone who has already proved they are allowed to, and who would
 * otherwise go and find the password again every time and eventually keep it somewhere
 * worse than this.
 *
 * **The week runs from the unlock and is never extended by use.** Refreshing it on every
 * open is the easy reflex and it quietly removes the expiry: a page opened most days would
 * be remembered for as long as the habit lasts, which is not what the checkbox says.
 */
const KEEP = 7 * 86_400_000

/** The mark's side, in px. The name is set at 0.552 of it, 0.4 of it away. */
const MARK = 40

const STYLE = `
.tf-gate {
  min-height: 100vh; display: grid; place-items: center; padding: 24px; box-sizing: border-box;
  background: var(--tf-color-ground); color: var(--tf-color-ink);
  font: 13px/1.4 var(--tf-font-mono); -webkit-font-smoothing: antialiased;
}
.tf-gate * { box-sizing: border-box }
.tf-gate form {
  display: grid; gap: 16px; justify-items: center; text-align: center;
  grid-template-columns: minmax(0, 1fr); width: min(320px, 100%); margin: 0;
}
.tf-gate .lock { display: inline-flex; align-items: center; gap: ${MARK * 0.4}px }
.tf-gate .lock svg { width: ${MARK}px; height: ${MARK}px; flex: none }
.tf-gate .lock b {
  font-size: ${MARK * 0.552}px; font-weight: 600; letter-spacing: .08em;
  text-transform: uppercase; color: var(--tf-color-ink);
}
.tf-gate .ask { display: grid; gap: 14px; width: 100% }
.tf-gate input[type=password] {
  font: inherit; font-size: 13px; letter-spacing: .08em; padding: 10px 12px; width: 100%;
  min-height: 40px; margin: 0; color: var(--tf-color-ink); background: var(--tf-color-sunk);
  border: 1px solid var(--tf-color-sunk); border-radius: 2px;
}
.tf-gate input[type=password]::placeholder { color: var(--tf-color-muted); opacity: 1 }
.tf-gate input[type=password]:focus { outline: none; border-color: var(--tf-color-accent) }
.tf-gate input[type=password]:disabled { opacity: .55 }
/* The field is what would be retyped, so it takes the refusal's mark with the message. */
.tf-gate form.bad input[type=password] { border-color: var(--tf-color-breaking-text) }
.tf-gate label {
  display: flex; align-items: center; gap: 8px;
  font-size: 10.32px; letter-spacing: .08em; text-transform: uppercase;
  color: var(--tf-color-muted); cursor: pointer; user-select: none;
}
.tf-gate label input { width: auto; margin: 0; accent-color: var(--tf-color-accent) }
.tf-gate label[hidden] { display: none }
.tf-gate .act { display: grid; gap: 6px }
.tf-gate button {
  font: inherit; font-size: 11.04px; font-weight: 500; letter-spacing: .08em;
  text-transform: uppercase; padding: 11px 14px; width: 100%; cursor: pointer;
  color: var(--tf-color-on-accent); background: var(--tf-color-accent);
  border: 1px solid transparent; border-radius: 0;
}
.tf-gate button:not(:disabled):hover { background: var(--tf-color-accent-hover) }
.tf-gate button:disabled { opacity: .6; cursor: default }
/* Holds its height at rest, so a refusal cannot shove the button out from under the
   cursor about to press it again. */
.tf-gate p { margin: 0; min-height: 1.4em; font-size: 12px; color: var(--tf-color-muted) }
.tf-gate p.bad { color: var(--tf-color-breaking-text) }
`

/*
 * The field and the checkbox: left, against the field's edge, though the page is centred —
 * a checkbox centred with its label as a pair lands the box itself on no axis at all. The
 * action and what it answers are one pair, tighter than the column's own gap, or the
 * message reads as the form trailing off.
 */
const FORM = `<form>
  <span class="lock"><span class="mark"></span><b></b></span>
  <div class="ask">
    <input type="password" autocomplete="off" placeholder="password" aria-label="password" />
    <label><input type="checkbox" checked /> remember for a week</label>
    <div class="act">
      <button type="submit">Unlock</button>
      <p role="status"></p>
    </div>
  </div>
</form>`

interface Parts {
  readonly root: HTMLElement
  readonly style: HTMLStyleElement
  readonly form: HTMLFormElement
  readonly field: HTMLInputElement
  readonly keep: HTMLLabelElement
  readonly box: HTMLInputElement
  readonly go: HTMLButtonElement
  readonly say: HTMLParagraphElement
}

function part<T extends Element>(root: Element, selector: string, type: new () => T): T {
  const found = root.querySelector(selector)
  if (!(found instanceof type)) throw new Error(`the gate has no ${selector}`)
  return found
}

function draw({ name, mark }: GateOptions): Parts {
  const style = document.createElement('style')
  style.textContent = STYLE
  document.head.append(style)
  const root = document.createElement('div')
  root.className = 'tf-gate'
  root.innerHTML = FORM
  part(root, '.mark', HTMLSpanElement).outerHTML = mark
  part(root, '.lock b', HTMLElement).textContent = name
  document.body.append(root)
  return {
    root,
    style,
    form: part(root, 'form', HTMLFormElement),
    field: part(root, 'input[type=password]', HTMLInputElement),
    keep: part(root, 'label', HTMLLabelElement),
    box: part(root, 'input[type=checkbox]', HTMLInputElement),
    go: part(root, 'button', HTMLButtonElement),
    say: part(root, 'p', HTMLParagraphElement),
  }
}

/*
 * The message and the field are marked together. A refusal names the one thing that would
 * be retyped, so the field carries it too rather than leaving a red line beside a box that
 * looks untouched.
 */
function tell(parts: Parts, text: string, bad = false): void {
  parts.say.textContent = text
  parts.say.className = bad ? 'bad' : ''
  parts.form.className = bad ? 'bad' : ''
}

function busy(parts: Parts, on: boolean): void {
  parts.go.disabled = on
}

/**
 * Remembering a machine that has already been let in.
 *
 * **What is kept is the derived key, never the password.** They open this one page equally,
 * so the choice costs nothing — but a password is a thing people reuse, and one sitting in
 * a browser profile is a liability reaching further than the page it was given for. A raw
 * AES key opens exactly this seal and nothing else.
 *
 * Filed under the salt, which is fresh on every seal. Two sealed pages never read each
 * other's entry — `file://` pages may share one storage area — and sealing a page again
 * silently drops the old memory rather than unlocking with a key that no longer fits.
 *
 * Every access is wrapped, because storage is not a given: private modes and some
 * `file://` configurations throw on the property rather than reporting it absent. A gate
 * that cannot remember must still open.
 */
interface Vault {
  readonly usable: boolean
  recall(): string | null
  keep(key: string): void
  forget(): void
}

function shelf(probe: string): Storage | null {
  try {
    // A scratch entry, never the real one: writing and deleting the real one to prove the
    // store works would destroy what the store was being checked for, on every load.
    const s = window.localStorage
    s.setItem(probe, '1')
    s.removeItem(probe)
    return s
  } catch {
    return null
  }
}

function vaultAt(name: string): Vault {
  const store = shelf(`${name}:?`)
  const forget = (): void => {
    try {
      store?.removeItem(name)
    } catch {
      // Nothing to do about a store that will not let go, and nothing worth saying.
    }
  }
  const recall = (): string | null => {
    try {
      const held: unknown = JSON.parse(store?.getItem(name) ?? 'null')
      if (
        typeof held === 'object' &&
        held !== null &&
        'k' in held &&
        typeof held.k === 'string' &&
        'until' in held &&
        typeof held.until === 'number' &&
        held.until > Date.now()
      )
        return held.k
    } catch {
      // Unreadable is the same as absent, and is cleared like an expired one.
    }
    forget()
    return null
  }
  const keep = (key: string): void => {
    try {
      store?.setItem(name, JSON.stringify({ k: key, until: Date.now() + KEEP }))
    } catch {
      // A full or refusing store is not worth a word: they asked to be remembered, not to
      // be told about quota.
    }
  }
  return { usable: store !== null, recall, keep, forget }
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}

function base64(buf: ArrayBuffer): string {
  const view = new Uint8Array(buf)
  let s = ''
  for (const b of view) s += String.fromCharCode(b)
  return btoa(s)
}

/*
 * Extractable, because a key that cannot be serialised cannot be remembered. Nothing is
 * given up by it: anything able to read the store can equally read the page once it is open.
 */
async function derive(password: string, sealed: Sealed): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: bytes(sealed.salt), iterations: sealed.iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    true,
    ['decrypt'],
  )
}

const reuse = (key: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', bytes(key), { name: 'AES-GCM' }, true, ['decrypt'])

/**
 * The plaintext, still compressed, or `null` when the key is wrong. The tag is what answers
 * *was that the password* — a tampered file fails it exactly as a wrong password does — so
 * this failing means one thing and is reported as one thing.
 */
async function decrypt(key: CryptoKey, sealed: Sealed): Promise<ArrayBuffer | null> {
  try {
    return await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes(sealed.iv) },
      key,
      bytes(sealed.data),
    )
  } catch {
    return null
  }
}

/** Gzip was undone by the browser, so there is no library to ship. */
function inflate(packed: ArrayBuffer): Promise<string> {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

/**
 * Past the tag, so the password was right and every failure from here is the file being
 * broken. Kept apart deliberately: a fault in the inflate reported as a bad password is a
 * bug nobody can ever see, because the reader would retype the one thing already correct.
 */
async function finish(parts: Parts, options: GateOptions, packed: ArrayBuffer): Promise<void> {
  try {
    await options.open(await inflate(packed))
  } catch (err) {
    busy(parts, false)
    parts.field.disabled = false
    tell(parts, `right password, damaged file — ${err instanceof Error ? err.name : 'Error'}`, true)
    return
  }
  parts.root.remove()
  parts.style.remove()
}

async function unlockHeld(
  parts: Parts,
  options: GateOptions,
  vault: Vault,
  held: string,
): Promise<void> {
  parts.field.disabled = true
  busy(parts, true)
  tell(parts, 'remembered on this machine — unlocking…')
  const packed = await reuse(held).then(
    (key) => decrypt(key, options.sealed),
    () => null,
  )
  if (packed === null) {
    // A key that no longer fits is not worth a word to the reader: drop it and let them
    // type the password as if nothing was stored. It goes to the console all the same —
    // this path looks exactly like working correctly, so without a trace a fault here is
    // one nobody can ever be told about. The page has no command line to hand it back to.
    // oxlint-disable-next-line no-console -- the only witness a silent fallback leaves
    console.debug(`${options.vault}: stored key rejected`)
    vault.forget()
    parts.field.disabled = false
    busy(parts, false)
    tell(parts, '')
    parts.field.focus()
    return
  }
  await finish(parts, options, packed)
}

async function submit(parts: Parts, options: GateOptions, vault: Vault): Promise<void> {
  busy(parts, true)
  tell(parts, 'unlocking…')
  const key = await derive(parts.field.value, options.sealed)
  const packed = await decrypt(key, options.sealed)
  if (packed === null) {
    busy(parts, false)
    tell(parts, 'that is not the password', true)
    parts.field.select()
    return
  }
  if (parts.box.checked && vault.usable) {
    vault.keep(base64(await crypto.subtle.exportKey('raw', key)))
  }
  await finish(parts, options, packed)
}

/** Draws the gate over the page and opens the seal when it can. */
export function gate(options: GateOptions): void {
  const parts = draw(options)

  // Not a permission the page can ask for: WebCrypto is absent outside a secure context, so
  // a plain-http host on anything but loopback cannot run this at all. Better to say which
  // of the two fixes applies than to leave a prompt that would refuse every password.
  if (!window.isSecureContext) {
    parts.field.disabled = true
    busy(parts, true)
    parts.keep.hidden = true
    tell(parts, 'needs https, or open the file directly', true)
    return
  }

  const vault = vaultAt(`${options.vault}:${options.sealed.salt}`)
  // Offering to remember where nothing can be stored would be a promise the page cannot
  // keep, so the offer is withdrawn rather than ignored.
  parts.keep.hidden = !vault.usable

  parts.form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (parts.go.disabled) return
    void submit(parts, options, vault)
  })

  // Once a machine is remembered there is no screen left to press anything on, so the way
  // back is something typed at the address. The query only: a page's hash is its own —
  // walkdown's is a claim id, and a claim may be called anything, `forget` included.
  if (/forget/.test(location.search)) {
    vault.forget()
    tell(parts, 'forgotten on this machine')
  } else {
    const held = vault.recall()
    if (held !== null) {
      void unlockHeld(parts, options, vault, held)
      return
    }
  }
  parts.field.focus()
}
