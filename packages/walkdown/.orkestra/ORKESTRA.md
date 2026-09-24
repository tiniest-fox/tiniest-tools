# Working in walkdown

Project guidance injected into every step. `CLAUDE.md` is the entry point and is
kept current — read it before anything else. `README.md` says what walkdown is,
and `STATUS.md` where it stands and what is left for v1.

## Non-negotiables

- **`pnpm verify` must pass with zero warnings.** It runs fmt:check → check →
  lint → knip → test. A change is not finished until it does. A stage that fails
  with `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN` means the worktree's `node_modules` no
  longer matches the lockfile: run `pnpm install` and run the check again.
- **Never weaken a lint rule to make code pass.** If a rule seems wrong, say so in
  your output — do not edit `.oxlintrc.json`.
- **Background work holds the step open.** A command left running in the
  background outlives your answer and there is no timeout. Never background a
  watcher or a server.
