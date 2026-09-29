import { asBoolean, parseArgs } from '@tiniestfox/kit/args'
import { jsonSchema, reference as generate } from '../reference/generate.ts'

export function reference(argv: string[]): void {
  const { flags } = parseArgs(argv, { booleans: ['json'] })
  process.stdout.write(asBoolean(flags['json']) ? `${jsonSchema()}\n` : generate())
}
