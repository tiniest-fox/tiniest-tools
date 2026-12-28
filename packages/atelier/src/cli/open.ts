// # Opening something in the person's browser

import { spawn } from 'node:child_process'

/**
 * Hands a URL or a file to the desktop, and does not wait. A machine with no desktop has
 * nothing to hand it to; the caller has printed where the thing is, so that is not an error.
 */
export function openInBrowser(target: string): void {
  const opener =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
  spawn(opener, [target], { detached: true, stdio: 'ignore' })
    .on('error', () => {})
    .unref()
}
