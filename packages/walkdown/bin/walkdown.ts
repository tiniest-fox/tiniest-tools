#!/usr/bin/env node
import { main } from '@tiniestfox/kit/cli'
import { WALKDOWN } from '../src/cli/index.ts'

// Node strips the types off this file and its imports and runs what is left, so
// there is no build step in a checkout — see tsconfig.json.
main(WALKDOWN)
