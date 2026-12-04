# Working in tiniest-tools

Project guidance injected into every step. This is a pnpm workspace: each tool is a
package under `packages/`. Read the root `CLAUDE.md`, then the `CLAUDE.md` of every
package the change touches, before anything else — each is kept current and is the
entry point for work inside that package.

## Non-negotiables

- **`pnpm verify` at the root must pass with zero warnings.** It runs every
  package's own `verify` in turn. A change is not finished until it does. A stage
  that fails with `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN` means the worktree's
  `node_modules` no longer matches the lockfile: run `pnpm install` at the root and
  run the check again.
- **One lockfile, at the root.** Add a dependency with `pnpm --filter <package> add`,
  never by running `pnpm install` inside a package directory.
- **Never weaken a lint rule to make code pass.** If a rule seems wrong, say so in
  your output — do not edit any `.oxlintrc.json`.
- **Background work holds the step open.** A command left running in the
  background outlives your answer and there is no timeout. Never background a
  watcher or a server.
