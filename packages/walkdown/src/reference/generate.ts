import { z } from 'zod'
import {
  ClaimHeader,
  FIGURES,
  GlossaryEntry,
  PayloadFile,
  RecordHeader,
  Walkdown,
  WalkTableFile,
} from '../record/schema.ts'

/*
 * The component reference, generated from the schema's field descriptions so it cannot
 * drift from what `check` accepts. It describes what an author writes: the root
 * `index.md`'s header, a claim file's header, and each figure as the fence that holds it.
 * Every object the schema gives a title becomes a section; a field whose type is one of
 * those links to it. The walk is over zod's own
 * definition graph rather than a JSON Schema export, because the export names nothing.
 */

interface Section {
  readonly title: string
  readonly description: string
  readonly schema: z.ZodObject
  /** A figure's type: its fence's second word, which stands in for its `type` field. */
  readonly fence: string | null
}

const slug = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/ /g, '-')

export function reference(): string {
  return [
    '# The walkdown record',
    '',
    LAYOUT,
    '',
    'Every field, from the schema. A field marked *(optional)* may be left out.',
    '',
    fieldSections('##'),
  ].join('\n')
}

/** How a record is laid out on disk: what the field tables below are the fields of. */
export const LAYOUT = [
  'A record is a folder, named for the central claim’s id. Its `index.md` is the central',
  'claim. A claim with no supporting claims is one file, `<id>.md`; a claim with them is a',
  'folder, `<id>/`, holding its own `index.md` and a file or folder for each, listed in order',
  'by its header’s `claims`. A file or folder name is the claim’s whole id.',
  '',
  'Each file is a YAML header between `---` lines, then a markdown body. In the body, a',
  'fence opened at the start of its line with `yaml` and a figure type, ```` ```yaml flow ````,',
  'is a figure, and its YAML holds the figure’s fields; everything else is markdown. A',
  'figure whose text holds a line of three backticks opens with four.',
  '',
  'Where a paragraph lists things, write them as a bulleted list, one to a line, in any',
  'markdown: a body, a `line`, a caption, a table cell.',
].join('\n')

/** A section per titled object, from the headers down, each headed at `level`. */
export function fieldSections(level: string): string {
  const sections: Section[] = []
  // By title, not by object: `.describe()` on a field clones the shape, so the two sides
  // of a before-after are two objects with one title and one section.
  const queued = new Set<string>()

  const enqueue = (schema: z.ZodObject, fence: string | null = null): string => {
    const meta = schema.meta()
    const title = meta?.title ?? 'object'
    if (!queued.has(title)) {
      queued.add(title)
      sections.push({ title, description: meta?.description ?? '', schema, fence })
    }
    return `[${title}](#${slug(title)})`
  }

  // `z.core.$ZodType` because a wrapper's `innerType` and an array's `element` are typed
  // as the core class; the `instanceof` checks narrow to the classic one either way.
  const typeOf = (schema: z.core.$ZodType): string => {
    if (schema instanceof z.ZodOptional) return typeOf(schema.def.innerType)
    if (schema instanceof z.ZodString) return 'text'
    if (schema instanceof z.ZodNumber) return 'number'
    if (schema instanceof z.ZodBoolean) return '`true` or `false`'
    if (schema instanceof z.ZodLiteral) return oneOf(schema.def.values.map(String))
    if (schema instanceof z.ZodEnum) return oneOf(Object.keys(schema.def.entries))
    if (schema instanceof z.ZodArray) return `list of ${typeOf(schema.def.element)}`
    if (schema instanceof z.ZodTuple) return `[${schema.def.items.map(typeOf).join(', ')}]`
    if (schema instanceof z.ZodRecord)
      return `map of ${typeOf(schema.def.keyType)} to ${typeOf(schema.def.valueType)}`
    if (schema instanceof z.ZodObject) return enqueue(schema)
    // A body block is a string or one of the figures: one flat list, not a list in a list.
    if (schema instanceof z.ZodUnion) return `one of ${options(schema).map(typeOf).join(', ')}`
    // A payload's `data`: `z.json()` is a lazy union of every JSON value.
    if (schema instanceof z.ZodLazy) return 'any JSON value'
    // Every type the schema uses is named above; this is what a new one reads as until it is.
    return 'value'
  }

  const rows = (section: Section): string[] => {
    // `shape` is loosely typed; naming the value type is what lets `instanceof` narrow it.
    const fields: Record<string, z.core.$ZodType> = section.schema.shape
    // A figure's `type` is written as its fence's second word, never as a field.
    const written = Object.entries(fields).filter(
      ([name]) => section.fence === null || name !== 'type',
    )
    return written.map(([name, field]) => {
      const optional = field instanceof z.ZodOptional
      // `.optional()` wraps the field, and the description sits on whichever of the two
      // was described.
      const own = describedOn(field)
      const description = own !== '' ? own : optional ? describedOn(field.def.innerType) : ''
      return `| \`${name}\` | ${typeOf(field)}${optional ? ' *(optional)*' : ''} | ${description.replace(/\|/g, '\\|')} |`
    })
  }

  enqueue(RecordHeader)
  enqueue(ClaimHeader)
  for (const { type, schema } of FIGURES) enqueue(schema, type)
  // Not in any header or fence: a flow names it by path, so it is listed after the figures.
  enqueue(PayloadFile)
  // A walkthrough names its table file by path in the same way.
  enqueue(WalkTableFile)
  // Nor this: `glossary.yaml` is a list of them beside the root `index.md`.
  enqueue(GlossaryEntry)
  const out: string[] = []
  // `sections` grows while it is walked: a section's rows enqueue the objects they name.
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i]
    if (section === undefined) break
    const fence =
      section.fence === null
        ? []
        : [`Written as a fence: \`\`\`\` \`\`\`yaml ${section.fence} \`\`\`\`.`, '']
    out.push(
      `${level} ${section.title}`,
      '',
      section.description,
      '',
      ...fence,
      '| field | type | description |',
      '|---|---|---|',
      ...rows(section),
      '',
    )
  }
  return out.join('\n')
}

// `a`, `b` or `c` — never `a | b`, which a Markdown table reads as a column break.
const oneOf = (values: readonly string[]): string => {
  const ticked = values.map((v) => `\`${v}\``)
  return ticked.length <= 1
    ? ticked.join('')
    : `${ticked.slice(0, -1).join(', ')} or ${ticked.at(-1) ?? ''}`
}

const options = (schema: z.ZodUnion): z.core.$ZodType[] =>
  schema.def.options.flatMap((o) => (o instanceof z.ZodUnion ? options(o) : [o]))

const describedOn = (schema: z.core.$ZodType): string =>
  z.globalRegistry.get(schema)?.description ?? ''

/**
 * The assembled record as JSON Schema, for a tool that wants one: the one whole value a
 * record is, where a header alone does not describe the folder.
 */
export function jsonSchema(): string {
  return JSON.stringify(z.toJSONSchema(Walkdown, { io: 'input' }), null, 2)
}
