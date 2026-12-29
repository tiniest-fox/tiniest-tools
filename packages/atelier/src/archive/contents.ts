// # A study's files, as a record keeps them
//
// Which files count, and the kit's hashing and unpacking held to that.

import { hashFiles as hashAll, type LeftOut } from '@tiniestfox/kit/archive/contents'
import { unpack as unpackAll } from '@tiniestfox/kit/archive/pack'

const LEFT_OUT = new Set(['.shots', '.DS_Store'])

/** What is left out: pictures `atelier shot` takes again on demand, and the desktop's litter. */
export const isLeftOut: LeftOut = (name) => LEFT_OUT.has(name)

/** Every file of a study, by its path inside it, with a hash of its contents. */
export const hashFiles = (studyDir: string): Record<string, string> => hashAll(studyDir, isLeftOut)

/** Unpacks a record's source into `into`, refusing one that is not what its manifest lists. */
export const unpack = (
  packed: string,
  into: string,
  files: Record<string, string>,
): Promise<void> => unpackAll(packed, into, files, isLeftOut)
