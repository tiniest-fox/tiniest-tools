import type { Watched } from './manifest.ts'

/**
 * What is wrong with a design, said the same way by every command that renders one.
 *
 * `check`, `read` and `shot` all open the same page and all learn the same things
 * about it going wrong. They used to report them three different ways: `check`
 * ordered them into stages and stopped at the first failure, while the other two
 * printed everything they had. That is not a presentation difference, it is two
 * answers to one question — a design whose manifest predates the current control
 * types printed one tidy line from `check` and twenty-seven from `read`.
 *
 * So the ordering lives here, once, and all three ask for it.
 *
 * **Stop at the first stage that fails.** A design that did not render has *every*
 * knob look dead and often every control look wrong, because nothing is on screen
 * for any of them to act on. Listing those under the `TypeError` that caused them
 * buries the only line worth reading, and a wall of findings with one real cause is
 * how a gate earns a reputation for crying wolf.
 */
export type Signals = {
  /** Did the frame ever signal that it had painted with real values. */
  ready: boolean
  /** `__atelierErrors` — carries its own `not rendering —` / `threw —` prefixes. */
  errors: string[]
  /** `__atelierLint` — the manifest checked against the markup. */
  lint: string[]
  /** Injection rules that matched nothing, so the render is of the untouched host. */
  missed: string[]
  watched: Watched
}

export type Problems = {
  stage: 'render' | 'manifest' | 'ok'
  /** Ready to print: deduped, and repeats of one complaint collapsed. */
  lines: string[]
  /**
   * Whether what this found makes the command's own output worthless.
   *
   * A design that never mounted has nothing to read and nothing worth
   * photographing; an injection that matched nothing means the picture is of the
   * host with nothing done to it, which reads as success. Both are why `read` and
   * `shot` exit non-zero. A manifest complaint is not blocking — the design is on
   * screen and the picture is real, it is just offering a knob that cannot work.
   */
  blocking: boolean
}

export function problemsOf(signals: Signals): Problems {
  const { ready, errors, lint, missed, watched } = signals

  const down = [
    ...(ready ? [] : ['did not signal ready within 15s']),
    ...errors,
    ...watched.thrown.map((line) => `threw — ${line}`),
    ...watched.console.map((line) => `console.error — ${line}`),
    ...missed.map((rule) => `injection matched nothing — ${rule}`),
  ]

  if (down.length > 0) return { stage: 'render', lines: collapse(down), blocking: true }
  if (lint.length > 0) return { stage: 'manifest', lines: collapse(lint), blocking: false }
  return { stage: 'ok', lines: [], blocking: false }
}

/**
 * The same complaint about twenty knobs, as one line rather than twenty.
 *
 * Every manifest issue is written `<what it is about>: <what is wrong>`, so
 * grouping on the second half is enough — and it is what makes the difference
 * between a report and a wall. Below three it is not worth the indirection and each
 * is printed whole, because naming the knob on its own line is easier to act on
 * than reading it out of a list.
 */
function collapse(lines: string[]): string[] {
  const kinds = new Map<string, string[]>()
  for (const line of new Set(lines)) {
    const split = /^([\w.]+): (.+)$/.exec(line)
    const complaint = split?.[2] ?? line
    const subject = split?.[1]
    const held = kinds.get(complaint) ?? []
    if (subject !== undefined) held.push(subject)
    kinds.set(complaint, held)
  }

  const out: string[] = []
  for (const [complaint, subjects] of kinds) {
    if (subjects.length === 0) {
      out.push(complaint)
    } else if (subjects.length < 3) {
      for (const subject of subjects) out.push(`${subject}: ${complaint}`)
    } else {
      const shown = subjects.slice(0, 6).join(', ')
      out.push(
        complaint,
        `  ${subjects.length} of them: ${shown}${subjects.length > 6 ? ', …' : ''}`,
      )
    }
  }
  return out
}
