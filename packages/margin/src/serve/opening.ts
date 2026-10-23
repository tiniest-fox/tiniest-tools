import type { Progress, Step, StepName } from '../record/model.ts'

/*
 * The steps `review` takes before its page can draw, kept as they happen so the page can
 * show them. The browser opens before the first one starts, so a slow fetch or a missing
 * record is seen in the page where the reviewer is already looking.
 */

const LABEL: Readonly<Record<StepName, string>> = {
  fetch: 'Fetching the record',
  read: 'Reading the record',
  check: 'Checking the record against the PR’s head',
  draw: 'Drawing the groups and Other',
}

const ORDER: readonly StepName[] = ['fetch', 'read', 'check', 'draw']

export class Opening {
  readonly pr: number
  private steps: Step[]
  private ready = false
  private failure: string | null = null
  private readonly told: PromiseWithResolvers<void> = Promise.withResolvers()

  constructor(pr: number) {
    this.pr = pr
    this.steps = ORDER.map((name) => ({ name, label: LABEL[name], detail: '', state: 'next' }))
  }

  /** Step `name` has started; every step before it is done. */
  start(name: StepName, detail: string): void {
    const at = ORDER.indexOf(name)
    this.steps = this.steps.map((s, i) =>
      i < at ? { ...s, state: 'done' } : i === at ? { ...s, detail, state: 'now' } : s,
    )
  }

  finish(): void {
    this.steps = this.steps.map((s) => ({ ...s, state: 'done' }))
    this.ready = true
  }

  /** The step under way failed, with what the terminal says. */
  fail(message: string): void {
    this.steps = this.steps.map((s) => (s.state === 'now' ? { ...s, state: 'failed' } : s))
    this.failure = message
  }

  /** What the page is sent. A failure, once sent, is known to have reached the page. */
  progress(): Progress {
    if (this.failure !== null) this.told.resolve()
    return { pr: this.pr, steps: this.steps, ready: this.ready, failed: this.failure }
  }

  /** Settles once the page has been sent the failure. */
  get failureShown(): Promise<void> {
    return this.told.promise
  }
}
