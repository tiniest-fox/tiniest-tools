// # The reader
//
// The reader, for a server: a file's text to the document the view draws, a change between
// two texts to the diff it draws, and where a file breaks the convention. Node only — it
// parses with oxc-parser and colours with shiki — so a host's page imports `longhand/view`
// and receives these as JSON.

export { checkFile } from './check.ts'
export type { Warning } from './convention.ts'
export { diffDoc } from './diff.ts'
export { readerOf, readFile } from './file.ts'
export * from './model.ts'
