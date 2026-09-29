/**
 * The message to show for something thrown. `catch (err)` hands back `unknown`,
 * and every reporting site wants the same one-line answer, so it is answered once
 * rather than re-derived with a different fallback each time.
 */
export function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  return 'unknown error'
}

/** The command was called wrongly: a missing argument, a path that is not there. */
export class UsageError extends Error {
  override readonly name = 'UsageError'
}
