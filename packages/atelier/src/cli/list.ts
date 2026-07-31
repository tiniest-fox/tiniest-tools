import fs from 'node:fs'
import path from 'node:path'
import { discover, findAtelierDir } from '../lib/paths.ts'

/** Local calendar day as `YYYY-MM-DD`. Mirrors dayKey in app/ui/Index.tsx. */
function dayKey(ms: number): string {
  const date = new Date(ms)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`
}

export function list(_argv: string[], cwd: string): void {
  const dir = findAtelierDir(cwd)
  if (dir === null) {
    console.log('\n  no .atelier here — run `atelier new <project>` to start one\n')
    return
  }

  const projects = discover(dir)
  if (projects.length === 0) {
    console.log(`\n  ${path.relative(cwd, dir) || dir} is empty — run \`atelier new <project>\`\n`)
    return
  }

  console.log()
  const today = dayKey(Date.now())
  let day: string | null = null
  for (const project of projects) {
    // discover() returns newest-created-first, so each day appears once and in
    // order — the same grouping the index draws, in the same sequence.
    const key = dayKey(project.created)
    if (key !== day) {
      day = key
      console.log(`  ${key}${key === today ? '  today' : ''}`)
    }
    console.log(`    ${project.slug}`)
    for (const version of project.versions) {
      // The round you would get from a bare ref, called out so the default is
      // visible rather than something you have to know.
      const latest = version === project.latest && project.versions.length > 1 ? '  ←' : ''
      console.log(`      ${version.name}${latest}`)
      for (const variant of version.variants) {
        const saved = path.join(version.savedDir, `${variant.name}.json`)
        const mark = fs.existsSync(saved) ? '  saved' : ''
        console.log(`        ${variant.name}${mark}`)
      }
    }
  }
  console.log()
}
