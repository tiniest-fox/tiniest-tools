// # The catalogue, surveyed beside the server
//
// One server's catalogue: what its newest survey found, and when a newer one lands.
//
// **Each survey runs in a child process**, because the checker's API is synchronous. Every
// question about a type blocks the thread that asks until the compiler answers, so a large
// catalogue surveyed in the server's own process stops it answering anything for seconds,
// whenever the walk is started. A child rather than a worker thread, because a thread blocked
// on the compiler cannot be stopped until it answers, and a command that is done with its
// server would wait for a survey nobody is going to read.
//
// The server and whatever is built over it read the same result, so a start surveys once.

import { fork, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isObject } from '@tiniestfox/kit/json'
import type { Survey } from './catalogue.ts'
import { readUserConfig } from './hostConfig.ts'

/** One server's catalogue, surveyed in the background. */
export type Surveys = {
  /** What the newest finished survey found. Null before the first, or with no catalogue. */
  readonly found: () => Survey | null
  /** Whether the first survey is still running, so an empty catalogue is not yet an answer. */
  readonly pending: () => boolean
  /** Resolves once the first survey has finished, whatever it found. */
  readonly first: Promise<void>
  /**
   * Survey again, because the source changed. What was found stays until the new one lands.
   * Asked while one is running, it runs once more after it, however often it was asked.
   */
  readonly resurvey: () => void
  /** Hear each survey finish, `found` already being its answer. */
  readonly onFinished: (listener: () => void) => void
  /** Stop, along with any survey still running. */
  readonly close: () => void
}

/** Beside this file, with its extension: source in a checkout, compiled in a package. */
const HERE = fileURLToPath(import.meta.url)
const CHILD = path.join(path.dirname(HERE), `surveyChild${path.extname(HERE)}`)

/** Whether a message's payload is a survey, as far as its readers index it. */
function isSurvey(value: unknown): value is Survey {
  return isObject(value) && Array.isArray(value['entries']) && Array.isArray(value['fixtures'])
}

/** Start surveying the catalogue of one `.atelier`, if its config names one. */
export function surveys(dir: string): Surveys {
  let found: Survey | null = null
  let running: ChildProcess | null = null
  let again = false
  let closed = false
  const listeners: Array<() => void> = []
  const { promise: first, resolve: finishFirst } = Promise.withResolvers<void>()
  let pending = readUserConfig(dir).catalogue !== null

  const finished = (): void => {
    running = null
    if (closed) return
    pending = false
    for (const listener of listeners) listener()
    finishFirst()
    if (again) start()
  }

  const start = (): void => {
    again = false
    // Not this process's flags: an `--inspect` here would hand the child the same port.
    const child = fork(CHILD, [dir], { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
    running = child
    child.on('message', (raw: unknown) => {
      if (!isObject(raw)) return
      const answer = raw['found']
      if (answer === null || isSurvey(answer)) found = answer
    })
    // A survey that died sent nothing, and leaves what the last one found. `close` rather
    // than `exit`, which can fire with the message still in the pipe; a child that never
    // started emits `error`, and not always `close` after it.
    let over = false
    const end = (): void => {
      if (over) return
      over = true
      finished()
    }
    child.once('close', end)
    child.once('error', end)
  }

  if (pending) start()
  else finishFirst()

  return {
    found: () => found,
    pending: () => pending,
    first,
    resurvey: () => {
      if (closed) return
      if (running === null) start()
      else again = true
    },
    onFinished: (listener) => listeners.push(listener),
    close: () => {
      closed = true
      running?.kill('SIGKILL')
      finishFirst()
    },
  }
}
