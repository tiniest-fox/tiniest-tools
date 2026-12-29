// # Reading a manifest
//
// A manifest comes from a place other people write to, and restoring turns what it says into
// paths on this disk. So a tool's reader checks each field with these, once, and nothing past
// it has to wonder about a name.

import { isObject } from '../json.ts'

/** A manifest's fields, unchecked but for its format: one from a newer tool is refused. */
export function openManifest(
  manifest: string,
  { tool, format }: { tool: string; format: number },
): { raw: Record<string, unknown>; format: number } {
  const raw: unknown = JSON.parse(manifest)
  if (!isObject(raw) || typeof raw['format'] !== 'number') throw new Error('not a manifest')
  if (raw['format'] > format) throw new Error(`written by a newer ${tool} — update to read it`)
  return { raw, format: raw['format'] }
}

// ## What a name may be

/** A single name in a path: not empty, not hidden, and no way out of its folder. */
export const isName = (text: string): boolean => isInside(text) && !/^\.|\//.test(text)

/** A path that stays inside the folder it is relative to. */
export const isInside = (text: string): boolean =>
  text !== '' &&
  !text.includes('\\') &&
  !text.includes('\0') &&
  text.split('/').every((part) => part !== '' && part !== '.' && part !== '..')

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** An ISO time to the millisecond, the only form an address is made from. */
export const isTime = (text: string): boolean => TIME.test(text)

// ## Fields

/** A field that has to be an object. */
export function objectAt(raw: Record<string, unknown>, key: string): Record<string, unknown> {
  const held = raw[key]
  if (!isObject(held)) throw new Error(`"${key}" is missing`)
  return held
}

/** A field that has to be a string. */
export function textAt(raw: Record<string, unknown>, key: string): string {
  const held = raw[key]
  if (typeof held !== 'string') throw new Error(`"${key}" is missing`)
  return held
}

/** A field that has to be a string of a certain shape. */
export function matching(
  raw: Record<string, unknown>,
  key: string,
  fits: (text: string) => boolean,
): string {
  const held = textAt(raw, key)
  if (!fits(held)) throw new Error(`"${key}" cannot be ${JSON.stringify(held)}`)
  return held
}

/** A path inside the record, which is about to be asked for by name, or null for none. */
export const partAt = (raw: Record<string, unknown>, key: string): string | null =>
  maybe(raw, key) === null ? null : matching(raw, key, isInside)

/** A string, or null when the field holds anything else. */
export const maybe = (raw: Record<string, unknown>, key: string): string | null => {
  const held = raw[key]
  return typeof held === 'string' ? held : null
}

/** The strings in a list. */
export const texts = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === 'string') : []

/** The objects in a list. */
export const objects = (raw: unknown): Record<string, unknown>[] =>
  Array.isArray(raw) ? raw.filter(isObject) : []

/** Files by path with a hash each, every path checked before anything compares or writes it. */
export function filesFrom(raw: Record<string, unknown>): Record<string, string> {
  const files: Record<string, string> = {}
  for (const [file, hash] of Object.entries(raw)) {
    if (!isInside(file) || typeof hash !== 'string') throw new Error(`bad file entry "${file}"`)
    files[file] = hash
  }
  return files
}
