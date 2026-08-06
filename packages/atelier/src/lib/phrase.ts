import { webcrypto } from 'node:crypto'
import { WORDS } from './words.ts'

/**
 * Words picked out of a hat, uniformly.
 *
 * The only part of this that can be wrong in a way nobody sees is the *picking*,
 * which is why it is here rather than behind a dependency. Two things it has to
 * get right and both are easy to get wrong:
 *
 * **A real random source.** `Math.random` is seeded, predictable and fine for
 * shuffling a carousel; a password made with it is a password anybody can
 * regenerate.
 *
 * **No modulo bias.** `value % 7772` is not uniform, because 2³² is not a whole
 * number of 7772s — the first few thousand words come up fractionally more
 * often, and the entropy quietly is not what the arithmetic below claims. So a
 * draw landing in the ragged tail above the last whole multiple is thrown away
 * and redrawn, which is exact rather than nearly right.
 */
function pick(): string {
  const limit = Math.floor(0x1_0000_0000 / WORDS.length) * WORDS.length
  const draw = new Uint32Array(1)
  let value = limit
  while (value >= limit) {
    webcrypto.getRandomValues(draw)
    value = draw[0] ?? 0
  }
  const word = WORDS[value % WORDS.length]
  if (word === undefined) throw new Error('the word list is empty')
  return word
}

/**
 * A passphrase, hyphen-joined.
 *
 * Words rather than characters because these get read down a phone and typed
 * back, and `6G1T-N3Y6-9PJM` loses that argument every time. The count is what
 * carries the strength: three words is 38.8 bits and dies to an afternoon of
 * offline guessing, which is the only kind that matters here — whoever holds a
 * sealed file guesses in their own code, at their own rate, unobserved.
 */
export function phrase(words: number): string {
  return Array.from({ length: words }, pick).join('-')
}
