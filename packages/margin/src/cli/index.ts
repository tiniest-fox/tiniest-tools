import type { Tool } from '@tiniestfox/kit/cli'
import { check } from './check.ts'
import { diff } from './diff.ts'
import { init, refreshSkill } from './init.ts'
import { publish } from './publish.ts'
import { push } from './push.ts'
import { review } from './review.ts'

const AUTHOR = '[<pr>] [--base <ref>] [--dir <folder>] [--remote <name>]'

export const MARGIN: Tool = {
  name: 'margin',
  summary: "review a pull request as its author's agent explained it",
  commands: {
    diff: {
      run: diff,
      forms: [
        {
          usage: `diff ${AUTHOR} [--json]`,
          says: [
            "print the pull request's diff from its merge base to HEAD, every line numbered on the head and a removed line as old N, the numbers a record names lines by; and where the record folder is",
          ],
        },
      ],
    },
    check: {
      run: check,
      forms: [
        {
          usage: `check ${AUTHOR} [--json]`,
          says: [
            'read the record folder and lay it over the diff: errors fail it; the changed lines no group names are notes, and go to Other',
          ],
        },
      ],
    },
    push: {
      run: push,
      forms: [
        {
          usage: `push [<pr>] [--dir <folder>] [--remote <name>]`,
          says: [
            "publish the record beside the pull request, on refs/margin/<pr>, stamped with the head and merge base it describes. Refuses a record that fails check, and refuses unless HEAD is the pull request's head",
          ],
        },
      ],
    },
    review: {
      run: review,
      forms: [
        {
          usage: 'review <pr> [--remote <name>] [--port <n>] [--no-open] [--json]',
          says: [
            "fetch the pull request's record and head, and serve its review in the foreground on 127.0.0.1, opening a browser. The review is submitted through gh as the person signed in. Ctrl-C stops it",
            '--json prints the review the page draws and serves nothing',
          ],
        },
      ],
    },
    publish: {
      run: publish,
      forms: [
        {
          usage: 'publish <pr> [--remote <name>] [--bucket <name>] [--out <file.html>]',
          says: [
            "build the pull request's review as one read-only page, sealed under the full SHA of the head its record was written at, and put it on Cloudflare R2 through wrangler at the same address every time, replacing the last. Refuses a record that was never pushed or no longer matches the head",
            'post the link and the SHA together in the pull request',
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
            'write the skill into <dir>, .claude/skills/margin by default. Every other command keeps a copy at the default place current',
          ],
        },
      ],
    },
  },
  before: (command, _argv, cwd) => {
    if (command !== 'init') refreshSkill(cwd)
  },
  footer: `
  The author's agent writes a record under .git/margin/<branch>/, which nothing can
  commit: index.md listing the groups, and one <group>.md per group. Without --base,
  the base is the pull request gh finds for the branch. The skill says how to write one.`,
}
