import path from 'node:path'
import { packageRoot } from '@tiniestfox/kit/paths'

export const PKG_ROOT = packageRoot(import.meta.url)
export const TEMPLATES = path.join(PKG_ROOT, 'templates')
/** Where `pnpm bundle` writes the page `serve` serves. */
export const PAGE_DIST = path.join(PKG_ROOT, 'dist', 'page')
