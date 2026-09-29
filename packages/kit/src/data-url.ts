import path from 'node:path'

/*
 * What a tool embeds to keep a built page to one file — the fonts and images a stylesheet
 * names, a record's screenshots — goes in as a data URL. The type is taken from the
 * extension, lowercased: a camera's `.JPG` is a JPEG like any other.
 */

const MIME: Readonly<Record<string, string>> = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}

/** The media type a file's extension names, or `application/octet-stream`. */
export function mimeOf(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
}

export function dataUrl(bytes: Uint8Array, type: string): string {
  return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`
}
