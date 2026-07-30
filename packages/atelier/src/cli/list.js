import fs from 'node:fs'
import path from 'node:path'
import { discover, findAtelierDir } from '../lib/paths.js'

export async function list(argv, cwd) {
  const dir = findAtelierDir(cwd)
  if (!dir) {
    console.log('\n  no .atelier here — run `atelier new <project>` to start one\n')
    return
  }

  const projects = discover(dir)
  if (projects.length === 0) {
    console.log(`\n  ${path.relative(cwd, dir) || dir} is empty — run \`atelier new <project>\`\n`)
    return
  }

  console.log()
  let month = null
  for (const project of projects) {
    if (project.month !== month) {
      month = project.month
      console.log(`  ${month}`)
    }
    console.log(`    ${project.slug}`)
    for (const variant of project.variants) {
      const saved = path.join(project.savedDir, `${variant.name}.json`)
      const mark = fs.existsSync(saved) ? '  saved' : ''
      console.log(`      ${variant.name}${mark}`)
    }
  }
  console.log()
}
