#!/usr/bin/env node
import { main } from '@tiniestfox/kit/cli'
import { ATELIER } from '../src/cli/index.ts'

// Node strips the types off this file and its imports and runs what is left, so
// there is no build step and nothing to keep in sync — see tsconfig.json.
main(ATELIER)
