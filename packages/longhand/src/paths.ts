// # longhand's paths
//
// Every path is found from the package's own root, never the working directory, so the
// commands find their templates and the bundled page whichever checkout they run in.

import path from 'node:path'
import { packageRoot } from '@tiniestfox/kit/paths'

export const PKG_ROOT = packageRoot(import.meta.url)
export const TEMPLATES = path.join(PKG_ROOT, 'templates')
/** Where `pnpm bundle` writes the page `serve` serves. */
export const PAGE_DIST = path.join(PKG_ROOT, 'dist', 'page')
