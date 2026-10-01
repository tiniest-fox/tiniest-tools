/*
 * CSV as RFC 4180 has it: fields split by commas, records by CRLF or LF, and a field in
 * double quotes may hold commas, quotes (doubled) and line breaks. Splitting on newlines
 * first is the trap: a free-text column holding a line break turns one row into two, and
 * nothing says so. A leading byte-order mark is dropped.
 *
 * A scan by character code rather than a regex, because the files are large: mite's
 * `daily_queries.csv` is 42 MB.
 */

const QUOTE = 34
const COMMA = 44
const LF = 10
const CR = 13

/** Records, each a list of fields; `limit` stops after that many, for a header alone. */
export function parseCsv(text: string, limit = Infinity): string[][] {
  const src = text.codePointAt(0) === 0xfeff ? text.slice(1) : text
  const records: string[][] = []
  let record: string[] = []
  let i = 0
  const n = src.length
  while (i < n && records.length < limit) {
    let field: string
    if (src.charCodeAt(i) === QUOTE) {
      ;[field, i] = quoted(src, i)
    } else {
      let end = i
      while (end < n && !isEnd(src.charCodeAt(end))) end++
      field = src.slice(i, end)
      i = end
    }
    record.push(field)
    const c = src.charCodeAt(i)
    if (c === COMMA) {
      i++
      // A comma at the very end is one more empty field.
      if (i === n) record.push('')
      continue
    }
    if (c === CR) i++
    if (src.charCodeAt(i) === LF) i++
    records.push(record)
    record = []
  }
  if (record.length > 0) records.push(record)
  return records
}

const isEnd = (c: number): boolean => c === COMMA || c === LF || c === CR

/** A quoted field from its opening quote: its text, and where the scan goes on from. */
function quoted(src: string, start: number): [string, number] {
  let out = ''
  let from = start + 1
  let i = src.length
  for (;;) {
    const q = src.indexOf('"', from)
    if (q === -1) {
      // An unclosed quote runs to the end of the file, as a lenient reader takes it.
      out += src.slice(from)
      break
    }
    out += src.slice(from, q)
    if (src.charCodeAt(q + 1) !== QUOTE) {
      i = q + 1
      break
    }
    out += '"'
    from = q + 2
  }
  // Anything between the closing quote and the separator is kept, not lost.
  let end = i
  while (end < src.length && !isEnd(src.charCodeAt(end))) end++
  return [out + src.slice(i, end), end]
}
