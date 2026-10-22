import { parseArgs } from '@tiniestfox/kit/args'
import { diagnostics, failed, fields, formatReport } from '@tiniestfox/kit/report'
import { refuseFork } from '../ref/gh.ts'
import { pushRecord, recordRef } from '../ref/transport.ts'
import { checkRecord } from './check.ts'
import { targetOf } from './target.ts'

/*
 * `margin push` publishes the record beside the pull request. It refuses a record that
 * fails `check` against the base as the remote has it now (`targetOf` fetches it), and
 * refuses unless local HEAD is the pull request's head: the record is stamped with HEAD,
 * and a reviewer reads it at the head GitHub has.
 */

export async function push(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const t = await targetOf(flags, positional, cwd, true)
  const pr = t.pr
  if (pr === null) throw new Error('push needs the pull request, and gh did not find it')
  refuseFork(pr)
  if (t.head !== pr.headRefOid)
    throw new Error(
      `HEAD is ${t.head.slice(0, 10)}, but #${pr.number}'s head is ${pr.headRefOid.slice(0, 10)}: push the branch, or pull it, first`,
    )
  const found = checkRecord(t)
  if (failed(found)) {
    console.log(
      formatReport([...diagnostics(found), '', `not pushed: ${t.dir} fails margin check`]),
    )
    process.exitCode = 1
    return
  }
  const result = pushRecord({
    repo: t.repo,
    dir: t.dir,
    pr: pr.number,
    remote: t.remote,
    head: t.head,
    base: t.base,
  })
  console.log(
    formatReport([
      result.pushed
        ? `pushed the record for #${pr.number}`
        : `the record for #${pr.number} is already pushed`,
      '',
      ...fields([
        ['ref', `${t.remote} ${recordRef(pr.number)}`],
        ['commit', result.stamp.commit],
        ['head', result.stamp.head],
        ['merge base', result.stamp.base],
      ]),
    ]),
  )
}
