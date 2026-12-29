// # Files, named with their sizes

import { list } from '@tiniestfox/kit/report'
import { sizeOf } from '../page/lookups.ts'

/** A report's list of files, each with its size. */
export const named = (files: readonly { path: string; size: number }[]): string[] =>
  list(files.map((one) => `${one.path}  ${sizeOf(one.size)}`))
