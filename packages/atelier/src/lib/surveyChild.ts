// # The survey's own process
//
// Forked by `surveys.ts` with a `.atelier` directory: walks that checkout's catalogue once,
// sends back what it found and exits.

import { componentFiles, nearestTsconfig, survey, type Survey } from './catalogue.ts'
import { readUserConfig } from './hostConfig.ts'
import { hostRoot } from './paths.ts'

/** The catalogue as the source declares it now, or null when nothing types it. */
async function walk(dir: string): Promise<Survey | null> {
  const { catalogue } = readUserConfig(dir)
  if (catalogue === null) return null
  const root = hostRoot(dir)
  const tsconfig = nearestTsconfig(root, catalogue.include)
  if (tsconfig === null) return null
  return survey(root, tsconfig, componentFiles(root, catalogue.include, catalogue.exclude))
}

const dir = process.argv[2]
if (dir === undefined) throw new Error('the survey was started without a directory')
const found = await walk(dir)
// The channel holds the process open, so it is hung up once the message has left.
process.send?.({ found }, () => process.disconnect?.())
