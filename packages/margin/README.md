# margin

Review a pull request as its author's agent explained it.

GitHub shows a pull request file by file, in path order. margin shows it the way the change
is built: cut into groups by concept, each showing the code that serves it — a file may be
split between groups, and a group may join pieces of several files — with a reason for each
file, the agent's notes beside the lines they are about, and concerns marked on the lines the
agent thinks a reviewer should look hard at. Every changed line is reachable: the lines no
group shows are gathered under Other.

- **The author's agent** writes a record, a folder of markdown files and an optional
  glossary under `.git/margin/<branch>/`, checks it against the pull request's diff with `margin check`, and
  publishes it with `margin push`, which stores it on `refs/margin/<pr>` in the pull
  request's own repository. When the change should be readable without margin, it runs
  `margin publish <pr>` on purpose — never from CI and never as part of `margin push` — which
  puts the review on R2 as one read-only page, sealed under the full SHA of the head the
  record was written at, at an address each republish replaces. The agent posts that SHA
  beside the link in the pull request; the link never carries it.
- **The reviewer** runs `margin review <pr>` in a clone of the repository. margin fetches the
  record and the pull request's head, checks the record still describes that head, and
  opens the review in a browser on its cover — the record's introduction, its groups in
  reading order, its glossary and the pull request's own description — then a rail of the
  record's groups, Other last, beside one group at a time. A term the glossary defines shows
  its definition wherever the record's prose uses it. Comments are drafted on any line, kept in
  the browser until they are sent, and submitted from the foot of the rail as one GitHub
  review — line comments, a summary, and approve or request changes — through the reviewer's own `gh`. On the reviewer's own pull
  request it posts comments only. A question about a line, a group or the whole pull
  request is copied as a prompt for the reviewer's own Claude session, which checks the
  record against the code at the head; a question is never kept, posted or sent anywhere
  but the clipboard. `review` serves on the same port from one run to the
  next, so drafts left in the browser are there when the same review is opened again.

A record stays valid at a new head while every range it names reads as it did and no new
hunk appears; otherwise margin reports it stale, and the author's agent writes it again.
Only pull requests whose branch is in the same repository can carry a record.

```bash
margin diff              # the PR's diff, numbered as a record names lines
margin check             # the record against the diff, and what is left for Other
margin push              # publish it on refs/margin/<pr>
margin review 412        # read and review #412
margin publish 412       # a sealed, read-only page of #412 on R2
```

`margin init` installs the skill that teaches an agent the format. `docs/setup.md` says
what margin needs before it runs, how to install it and the ways it runs.
