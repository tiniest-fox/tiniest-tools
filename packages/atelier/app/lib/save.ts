import type { Values } from './controls'
import { isObject } from '@tiniestfox/kit/json'

/**
 * Writes one design's values to its `saved/<design>.json`, and says where.
 *
 * Two callers: the panel's Save button, and the export control's "save and
 * export", which saves each design whose on-screen values differ before the
 * file is built. One fetch rather than two, so the answer is read the same way
 * in both places — and rejects with what the server said, since the message is
 * what either caller shows.
 */
export async function saveValues(
  designId: string,
  values: Values,
): Promise<{ json: string; png: string | null }> {
  const res = await fetch('/__atelier/save', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ designId, values }),
  })
  const body: unknown = await res.json().catch(() => null)
  if (!isObject(body) || body['ok'] !== true) {
    const error = isObject(body) && typeof body['error'] === 'string' ? body['error'] : null
    throw new Error(error ?? 'save failed')
  }
  return {
    json: typeof body['json'] === 'string' ? body['json'] : 'saved',
    png: typeof body['png'] === 'string' ? body['png'] : null,
  }
}
