/** Matches app/lib/state.ts so a CLI-built URL and a panel-built URL agree. */
export function encodeValues(values) {
  return Buffer.from(JSON.stringify(values), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Parse `--set fontSize=20` into a typed value: numbers and booleans, else string. */
export function parseSetValue(raw) {
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (raw !== '' && !Number.isNaN(Number(raw))) return Number(raw)
  return raw
}
