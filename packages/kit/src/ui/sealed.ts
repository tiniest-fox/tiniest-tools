/*
 * The shape a sealed payload travels in, shared by `seal.ts`, which writes it in Node, and
 * `gate.ts`, which opens it in a browser. Pure, so both programs check it.
 */

/**
 * Each part base64, and the iteration count the key was derived at, which rides with the
 * payload so the gate reads the number the seal used rather than holding a copy of its own
 * that could drift. Base64 cannot contain `<`, so this sits in a script element with
 * nothing to escape.
 */
export interface Sealed {
  readonly salt: string
  readonly iv: string
  readonly data: string
  readonly iterations: number
}

/** Whether `value` is a sealed payload, so a page can tell a sealed record from an open one. */
export function isSealed(value: unknown): value is Sealed {
  return (
    typeof value === 'object' &&
    value !== null &&
    'salt' in value &&
    typeof value.salt === 'string' &&
    'iv' in value &&
    typeof value.iv === 'string' &&
    'data' in value &&
    typeof value.data === 'string' &&
    'iterations' in value &&
    typeof value.iterations === 'number'
  )
}
