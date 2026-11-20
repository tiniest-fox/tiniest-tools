# TODO

Deferred work, each entry with the event that would make someone pick it up.

- **The `pseudo` skill carries no version.** stillroom and walkdown each write it beside
  their own skill, and whichever ran last wins, so a repository with both tools teaches the
  notation of the last one installed. Harmless while both release from this workspace with
  the same notation. Decide then whether the skill carries a version that an install
  refuses to downgrade. Trigger: the notation changes between a stillroom release and a
  walkdown release.

- **A failed browser launch leaves two folders in the temp dir.** Playwright makes
  `playwright-artifacts-*` and `playwright_chromiumdev_profile-*` before it spawns the
  browser and does not remove them when the spawn fails, so each candidate
  `launchChromium` tries and fails on leaves a pair behind on the user's machine. walkdown's
  audit test gives its child a scratch `TMPDIR` for this reason. Decide whether
  `launchChromium` launches each candidate under a temp dir of its own and deletes it on
  failure. Trigger: someone reports `playwright_chromiumdev_profile-*` piling up in their
  temp dir, or a Playwright release removes them itself.
