// # The command line
//
// longhand's commands, their usage and what each says in `--help`.

import type { Tool } from '@tiniestfox/kit/cli'
import { check } from './check.ts'
import { init, refreshSkill } from './init.ts'
import { serve } from './serve.ts'

/**
 * The tool the launcher runs: each command, and the skill refreshed before every one but
 * `init`.
 */
export const LONGHAND: Tool = {
  name: 'longhand',
  summary: 'a read-only code browser that shows a checkout as documents',
  commands: {
    serve: {
      run: serve,
      forms: [
        {
          usage: 'serve [<dir>] [--port <n>] [--base <ref>]',
          says: [
            "serve the browser over the checkout holding <dir>, the working directory's by default, in the foreground. Each file reads as a document, in the working tree or as its change since the merge base of HEAD with <ref>, main by default. The open file redraws as it is saved. Ctrl-C stops it",
          ],
        },
      ],
    },
    check: {
      run: check,
      forms: [
        {
          usage: 'check [<path> ...] [--base <ref>] [--json]',
          says: [
            'where TypeScript and CSS files break the comment convention, as warnings. A folder means every file under it the checkout lists. With no path, the files changed since the merge base of HEAD with <ref>, main by default. Always exits zero: every file still draws, and each warning says how',
          ],
        },
      ],
    },
    init: {
      run: init,
      forms: [
        {
          usage: 'init [<dir>]',
          says: [
            'write the skill, which teaches the comment convention, into <dir>, .claude/skills/longhand by default. Every other command keeps a copy at the default place current',
          ],
        },
      ],
    },
  },
  before: (command, _argv, cwd) => {
    if (command !== 'init') refreshSkill(cwd)
  },
  footer: `
  longhand reads only: it edits no file and opens none anywhere.`,
}
