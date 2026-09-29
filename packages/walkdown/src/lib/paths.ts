import path from 'node:path'
import { packageRoot } from '@tiniestfox/kit/paths'

export const PKG_ROOT = packageRoot(import.meta.url)
export const TEMPLATES = path.join(PKG_ROOT, 'templates')
