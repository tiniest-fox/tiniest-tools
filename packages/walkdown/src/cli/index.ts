import type { Tool } from '@tiniestfox/kit/cli'
import { audit } from './audit.ts'
import { build } from './build.ts'
import { check } from './check.ts'
import { hunks } from './hunks.ts'
import { init, refreshSkill } from './init.ts'
import { publish } from './publish.ts'
import { read } from './read.ts'
import { reference } from './reference.ts'

export const WALKDOWN: Tool = {
  name: 'walkdown',
  summary: 'walk a merged change from its headline down to the hunks it touched',
  commands: {
    hunks: {
      run: hunks,
      forms: [
        {
          usage: 'hunks <commit> --repo <dir> [--ids | --json]',
          says: ["the commit's hunks, each with the id a record names"],
        },
      ],
    },
    check: {
      run: check,
      forms: [
        {
          usage: 'check <record> [--repo <dir>]',
          says: [
            'is the record valid? with --repo, do its hunk ids resolve, and which hunks does nothing name (a warning)',
          ],
        },
      ],
    },
    read: {
      run: read,
      forms: [
        {
          usage: 'read <record> [--repo <dir>]',
          says: [
            'the record as text, screen by screen: the outline, the top page, then each page under it. With --repo, folded files print their counts and numbered lines',
          ],
        },
      ],
    },
    build: {
      run: build,
      forms: [
        {
          usage: 'build <record> --repo <dir> --out <file.html>',
          says: [
            'one self-contained page of the record, opened from disk with no network. Refuses a record check --repo refuses',
          ],
        },
      ],
    },
    publish: {
      run: publish,
      forms: [
        {
          usage: 'publish <record> --repo <dir> [--unsealed] [--bucket <name>] [--out <file.html>]',
          says: [
            "build the page and put it on Cloudflare R2 through wrangler, at <repo>/<pr number>.html in walkdown-exports--<owner>, and print its link. Sealed by default: it opens with the merged commit's full SHA. --unsealed publishes the page build writes. With no git remote, --bucket names the bucket",
          ],
        },
      ],
    },
    audit: {
      run: audit,
      forms: [
        {
          usage: 'audit <record> --repo <dir> --out <dir>',
          says: [
            'build the page into <dir>, open every page in a headless browser, and report layout defects, with one PNG per figure. Reports; exits 0 on a defect. Needs Chromium: npx playwright install chromium',
          ],
        },
      ],
    },
    reference: {
      run: reference,
      forms: [
        {
          usage: 'reference [--json]',
          says: ['every field of the record format, from the schema'],
        },
      ],
    },
    init: {
      run: init,
      forms: [
        {
          usage: 'init [<dir>]',
          says: [
            'write the authoring skill into <dir>, .claude/skills/walkdown by default. Every other command keeps a copy at the default place current',
          ],
        },
      ],
    },
  },
  before: (command, _argv, cwd) => {
    if (command !== 'init') refreshSkill(cwd)
  },
  footer: `
  A record is a folder: its index.md is the central claim, and each supporting claim
  is a markdown file or a folder beside it. walkdown reference says how to write one.

  The tool assumes nothing about where anything lives: every path is yours to give, and
  only init has a default.`,
}
