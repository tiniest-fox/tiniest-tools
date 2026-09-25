/*
 * The values the page needs from the format, kept apart from the schema. The schema
 * imports zod, and anything the page imports as a value is bundled into every built
 * page: zod with its locales is most of a megabyte. Types from `schema.ts` cost nothing,
 * so only constants live here.
 */

export const FORMAT_VERSION = 1

/**
 * `path#n`, with an optional `:a-b` slice over the hunk's printed lines. Kept as a regex
 * rather than a parsed object so the YAML stays one string per reference.
 */
export const HUNK_REF = /^(?<file>[^#\s]+)#(?<index>\d+)(?::(?<from>\d+)-(?<to>\d+))?$/

/** The kinds a claim may carry, in the order a row's evidence lists them. None is plain. */
export const CLAIM_KINDS = ['tradeoff', 'open', 'risk', 'breaking', 'measured'] as const
