import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from '../lib/args.js'
import { currentMonth, findAtelierDir, slugify, TEMPLATES } from '../lib/paths.js'
import { ensureInit } from './init.js'

const NAMES = 'abcdefghijklmnopqrstuvwxyz'

export async function newProject(argv, cwd) {
  const { flags, positional } = parseArgs(argv, { booleans: ['empty'] })
  const raw = positional[0]
  if (!raw) throw new Error('usage: atelier new <project-name> [--count 3] [--empty]')

  const slug = slugify(raw)
  if (!slug) throw new Error(`"${raw}" does not reduce to a usable name`)

  // Init is idempotent, so `atelier new` in a fresh repo is a single step.
  const existing = findAtelierDir(cwd)
  const { dir } = existing ? { dir: existing } : ensureInit(cwd)

  const month = currentMonth()
  const projectDir = path.join(dir, month, slug)
  if (fs.existsSync(projectDir)) {
    throw new Error(`${month}/${slug} already exists — pick another name or add files to it directly`)
  }
  fs.mkdirSync(projectDir, { recursive: true })

  const count = Math.max(1, Math.min(NAMES.length, Number(flags.count ?? 1)))
  const created = []

  if (!flags.empty) {
    const template = fs.readFileSync(path.join(TEMPLATES, 'variant.tsx'), 'utf8')
    for (let i = 0; i < count; i++) {
      const file = path.join(projectDir, `${NAMES[i]}.tsx`)
      fs.writeFileSync(file, template.replaceAll('__VARIANT__', NAMES[i]).replaceAll('__PROJECT__', raw))
      created.push(file)
    }
  }

  console.log(`\n  ${path.relative(path.dirname(dir), projectDir)}\n`)
  for (const file of created) console.log(`    ${path.basename(file)}`)
  console.log(`\n  Edit those, then:  atelier dev\n`)

  return { projectDir, created }
}
