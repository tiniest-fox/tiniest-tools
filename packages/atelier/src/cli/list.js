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
