---
title: The first step, where the question is also the instruction
line: The trak was created with one conversational step whose instruction is the opening message itself. Before, the prompt opened on the message and ended on it again, 954 words later, as the instruction. After, the instruction leads and the message follows under its new heading, so the same sentence appears twice, a few lines apart.
---

```yaml before-after
how: Rendered through buildStepPrompt at 17fa58df (before) and 291b2ffe (after).
before:
  where: the step prompt for step 0, rendered at 17fa58df
  text: |-
    # The request

    Remind me: did we add the ability for the composer to pitch a new trak?

    # Working in orkestra-ts

    Project guidance injected into every step. This is policy — the equivalent of a
    CLAUDE.md for agents working under Orkestra. Orkestra's own framing of a turn
    lives in `src/prompts/templates/`, not here.

    ## What this repository is

    A TypeScript reimplementation of Orkestra (`../orkestra`, ~120k LOC Rust),
    targeting the Adaptive Pipeline architecture rather than porting today's engine.
    It is a working vertical spike, not production, and it runs end to end against
    both a scripted agent and real Claude Code.

    `CLAUDE.md` is the entry point and is kept current — read it before anything
    else. It routes to `.claude/skills/` for how to write anything here, which is
    where every enforced rule and the reason it exists lives. There is no `docs/`.

    ## Non-negotiables

    - **`pnpm verify` must pass with zero warnings.** It runs fmt:check → check →
      lint → knip → docs:check → test. A change is not finished until it does; do not
      report success without running it. A stage that fails with
      `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN` is not a defect in the work: your worktree's
      `node_modules` no longer matches the lockfile, usually because you changed
      `package.json`. Run `pnpm install` in the worktree and run the check again.
    - **Never weaken a lint rule to make code pass.** Every rule in `.oxlintrc.json`
      exists because of a specific failure, and `house-style` and `provider-hazards`
      carry the ones that look most removable. If a rule seems wrong, say so in your
      output — do not edit the config.
    - **No prompt text in a `.ts` file.** Every word sent to an agent lives in
      `src/prompts/templates/*.md`.
    - **Real agent invocations cost money.** Use `model: haiku` and do not run
      `pnpm smoke` or `pnpm real:trak` unless the change is in the provider layer.
    - **Background work holds the step open.** A command you leave running in the
      background outlives your answer — the step does not move on until the last one
      ends, and there is no timeout. The only other way out is a person pressing stop
      on that job. So background a check you mean to read back, and never a watcher or
      a server that ends on nothing.
    - **A file under `.atelier/proof/` is this trak's evidence — never delete one.**
      It is read again by the step that opens the pull request, and that holds for a
      proof another step left as much as for your own. `atelier` says the opposite,
      in the `rm -rf .atelier/proof` it prints and in the `.atelier/proof/CLAUDE.md`
      it generates and auto-loads; this overrides both until the pull request is open.

    ## How we like a document to read

    Orkestra's own contract says how to write one. These are the two rules on top of
    it, and they are both about the numbers a section description carries.

    - **A width is a cap; a count is an expectation.** *Under forty words* is what
      you write under, and nothing asks you to reach it. *Three rows is the
      expectation* is the number a section of that kind usually runs to, not a
      quota — one row is a finished section, and going over costs the line above the
      table saying why.
    - **Get under it by cutting whole points, never by compressing prose.** Delete a
      sentence rather than telegraphing it — a row squeezed under forty words by
      dropping the articles and stacking the nouns is shorter and harder to read.
      Where the point has to stay, relocate it: a fenced block below the table, a
      `###` of its own, the section that carries the detail. Where it fits nowhere,
      exceed the cap and say in a line that you did.

    **Then cut it, before you file it.** One pass back over the finished artifact,
    putting every sentence, clause and example to four questions. A no on any one is a
    cut rather than a rewrite, and this pass is expected to remove whole paragraphs.

    | Ask | Cut when |
    |---|---|
    | Does the reader already know this? | it is the request, your instruction, or the step before yours, said back to them |
    | Would removing this phrase change what anyone does? | it is emphasis, a stake-raiser, or the point made a second time |
    | Does this example clarify, or fill a slot? | it is invented. One taken from what you actually ran or read earns its place |
    | Is it already in the diff, or in a document this reader is handed? | that copy is the true one; yours is the one that will go stale |

    Short is not a standard you draft to; it is what is left.

    ## Habits that fit this codebase

    - Read the neighbouring file before adding one. Placement is not a judgment
      call — every file has a kind, and the kind is determined by what it exports.
    - Prefer deleting an abstraction to adding a flag to it.
    - When a document records a decision that your change contradicts, update the
      document in the same change. Several already record reversals, and that
      history is load-bearing. What the work establishes for *everything built after*
      it — a way of doing things that did not exist before — is a different job and a
      later step's. Do not half-write it here.
    - Comments explain *why*, especially why an obvious-looking simplification is
      wrong. The codebase is dense with them on purpose.


    do whatever the user asks of you and when you feel like you've resolved what the user wants and things are done generate an artifact that wraps up the request

    ## The plan

    - 0-generic  ← YOU ARE HERE

    ## This step

    Remind me: did we add the ability for the composer to pitch a new trak?

    Produce the artifact named `0-generic`.
after:
  where: the step prompt for step 0, rendered at 291b2ffe
  text: |-
    # This step

    Remind me: did we add the ability for the composer to pitch a new trak?

    ## How this work was asked for

    Remind me: did we add the ability for the composer to pitch a new trak?

    # Working in orkestra-ts

    Project guidance injected into every step. This is policy — the equivalent of a
    CLAUDE.md for agents working under Orkestra. Orkestra's own framing of a turn
    lives in `src/prompts/templates/`, not here.

    ## What this repository is

    A TypeScript reimplementation of Orkestra (`../orkestra`, ~120k LOC Rust),
    targeting the Adaptive Pipeline architecture rather than porting today's engine.
    It is a working vertical spike, not production, and it runs end to end against
    both a scripted agent and real Claude Code.

    `CLAUDE.md` is the entry point and is kept current — read it before anything
    else. It routes to `.claude/skills/` for how to write anything here, which is
    where every enforced rule and the reason it exists lives. There is no `docs/`.

    ## Non-negotiables

    - **`pnpm verify` must pass with zero warnings.** It runs fmt:check → check →
      lint → knip → docs:check → test. A change is not finished until it does; do not
      report success without running it. A stage that fails with
      `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN` is not a defect in the work: your worktree's
      `node_modules` no longer matches the lockfile, usually because you changed
      `package.json`. Run `pnpm install` in the worktree and run the check again.
    - **Never weaken a lint rule to make code pass.** Every rule in `.oxlintrc.json`
      exists because of a specific failure, and `house-style` and `provider-hazards`
      carry the ones that look most removable. If a rule seems wrong, say so in your
      output — do not edit the config.
    - **No prompt text in a `.ts` file.** Every word sent to an agent lives in
      `src/prompts/templates/*.md`.
    - **Real agent invocations cost money.** Use `model: haiku` and do not run
      `pnpm smoke` or `pnpm real:trak` unless the change is in the provider layer.
    - **Background work holds the step open.** A command you leave running in the
      background outlives your answer — the step does not move on until the last one
      ends, and there is no timeout. The only other way out is a person pressing stop
      on that job. So background a check you mean to read back, and never a watcher or
      a server that ends on nothing.
    - **A file under `.atelier/proof/` is this trak's evidence — never delete one.**
      It is read again by the step that opens the pull request, and that holds for a
      proof another step left as much as for your own. `atelier` says the opposite,
      in the `rm -rf .atelier/proof` it prints and in the `.atelier/proof/CLAUDE.md`
      it generates and auto-loads; this overrides both until the pull request is open.

    ## How we like a document to read

    Orkestra's own contract says how to write one. These are the two rules on top of
    it, and they are both about the numbers a section description carries.

    - **A width is a cap; a count is an expectation.** *Under forty words* is what
      you write under, and nothing asks you to reach it. *Three rows is the
      expectation* is the number a section of that kind usually runs to, not a
      quota — one row is a finished section, and going over costs the line above the
      table saying why.
    - **Get under it by cutting whole points, never by compressing prose.** Delete a
      sentence rather than telegraphing it — a row squeezed under forty words by
      dropping the articles and stacking the nouns is shorter and harder to read.
      Where the point has to stay, relocate it: a fenced block below the table, a
      `###` of its own, the section that carries the detail. Where it fits nowhere,
      exceed the cap and say in a line that you did.

    **Then cut it, before you file it.** One pass back over the finished artifact,
    putting every sentence, clause and example to four questions. A no on any one is a
    cut rather than a rewrite, and this pass is expected to remove whole paragraphs.

    | Ask | Cut when |
    |---|---|
    | Does the reader already know this? | it is the request, your instruction, or the step before yours, said back to them |
    | Would removing this phrase change what anyone does? | it is emphasis, a stake-raiser, or the point made a second time |
    | Does this example clarify, or fill a slot? | it is invented. One taken from what you actually ran or read earns its place |
    | Is it already in the diff, or in a document this reader is handed? | that copy is the true one; yours is the one that will go stale |

    Short is not a standard you draft to; it is what is left.

    ## Habits that fit this codebase

    - Read the neighbouring file before adding one. Placement is not a judgment
      call — every file has a kind, and the kind is determined by what it exports.
    - Prefer deleting an abstraction to adding a flag to it.
    - When a document records a decision that your change contradicts, update the
      document in the same change. Several already record reversals, and that
      history is load-bearing. What the work establishes for *everything built after*
      it — a way of doing things that did not exist before — is a different job and a
      later step's. Do not half-write it here.
    - Comments explain *why*, especially why an obvious-looking simplification is
      wrong. The codebase is dense with them on purpose.


    do whatever the user asks of you and when you feel like you've resolved what the user wants and things are done generate an artifact that wraps up the request

    ## The plan

    - 0-generic  ← YOU ARE HERE

    Produce the artifact named `0-generic`.
```

```yaml excerpt
src: captured
where: log.jsonl line 4 · what step 0 filed, under "What happened"
text: "**No.** The composer cannot pitch a new trak. It was designed and deliberately left unbuilt. […]"
```
