import { scratchDir } from '@tiniestfox/kit/scratch'

/**
 * A fresh directory under the OS temp dir, named for the test that asked, and deleted when
 * the test file's process ends.
 */
export function tmpDir(name: string): string {
  return scratchDir(`atelier-${name}`)
}
