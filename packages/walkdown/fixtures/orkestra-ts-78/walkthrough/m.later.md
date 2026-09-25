---
title: "A later step: the ui-prototype step, four entries in"
line: "This is the turn that went wrong. Its own instruction sat at word 1,501, after the guidance, the plan and the previous step's document; the question was the first thing in the prompt, under `# The request`. After #78 the instruction is the first thing, and the question follows it, dated by \"It started as:\"."
---

```yaml before-after
how: Rendered through buildStepPrompt at 17fa58df (before) and 291b2ffe (after).
before:
  where: the step prompt for step 4, rendered at 17fa58df
  text: |-
    # The request

    Remind me: did we add the ability for the composer to pitch a new trak?

    ## Requirements

    Recorded as the work went, oldest first. **Later entries win** over earlier ones —
    nothing is edited or withdrawn, so a revision is simply the last word on its
    subject. Each says which stage recorded it.

    **`assumed` means nobody confirmed it.** Somebody read it into the work; treat it
    as the current reading rather than as agreed, and say so if your step finds it
    wrong.

    - **stated** — a UI prototype round settling the hand-off card and the finishing gate's presses together, before the build — nobody has seen either
      *2-think-through*
    - **stated** — a hand-off is accepted unattended on `auto` and gates only on `smart` and `manual`; the handed-off trak inherits the mode, and nothing bounds a chain of hand-offs. This reverses `notes/2026-08/branching-into-new-traks.md`, which says every mode stops and lists the unbounded chain as its reason — the build updates that note in the same change.
      *2-think-through*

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


    Read `.claude/skills/atelier/SKILL.md` first. The harness handles display,
    controls and saving; **spend your effort on the design.**

    **Nothing you write here is the implementation.** The study is throwaway, it lives
    under `.atelier/`, and no later step will build from your code — it will build
    from `What it settles`. Writing production-grade component code here is the
    failure mode: it costs the turn, and it tempts the step after you into inheriting
    a structure nobody reviewed.

    **A screen has to work on a phone, so a direction that only holds at desk width is
    half a direction.** The app installs to a home screen and 375px is the narrowest
    viewport in scope. Put the phone up beside the desk and say what moves between them —
    which controls survive, what the 44px touch floor does to a dense row, what the notch
    and the home indicator take. `client-style`'s phone section has the seam the
    implementation will be held to. Two exemptions: **a screen whose only host is the desktop
    shell's own window** — nothing serves it to a phone, so a narrow window is the survival
    width to judge it at instead — and **a second view of a screen that already has a phone
    layout**, which may be desk only, as the trak list's hex map is. The second is a view and
    never a screen: say which one still answers everything on a phone, because if none does
    you have designed a desk-only screen and called it a view.

    **You are settling what it should be, not whether it can be built.** A technical
    uncertainty is somebody else's step. If the design turns on one — this layout only
    works if the API can return X — that is `Still open`, not something to go and
    prove.

    **You are not the one choosing.** Put the directions up, make each one argue
    something different, and say what was picked. A study that presents one direction
    and a recommendation asked the person to ratify, not to decide, and that is the
    expensive kind of agreement.

    Read before you ask: the tokens are in a config, the component you are replacing
    already has its states, the existing studies under `.atelier/` may have settled
    half of it. Then ask about the gaps — a round that answers a question nobody asked
    costs a rebuild, a look, and the person's attention, and none of it is bought back
    by the designs being good.

    ## The plan

    - 0-generic — `.orkestra/.trak/0-generic.md`
    - 2-think-through — `.orkestra/.trak/2-think-through.md`
    - 4-ui-prototype  ← YOU ARE HERE
    - 5-scope-and-approach
    - 6-build
    - 7-review
    - 8-write-docs
    - 9-pull-request

    ## This step

    Build a study of the two screens a composer hand-off needs, together, so a person can look at them: the card that carries a hand-off — its description, the base branch it will be cut from by name, and that it never comes back — and the finishing gate that now stops on `smart` and `manual` with Approve and Send it back. The card is the only thing keeping a hand-off from reading as a spawn, so that distinction is what the study has to make visible.

    ## The step before yours: 2-think-through

    Here in full, so you do not have to open it. Everything earlier is a path above.

    ## Where this got to

    **Build it.** `handOff` — one optional field on the composer's *the work is already done* answer, carrying a description and nothing else, cut from the repository's default branch, never coming back.

    The forcing case is reachable now, and the engine already asks for this feature in its own words. Three refusal messages tell the composer to leave work to a new trak and give it no way to say so: `landedRefusal` (`src/workflow/domain/outputs/composer-output.ts:144`), the two arms of `walk` (`:203`, `:204`), and `assemble.ts:263`. A trak whose branch merged through a `merged` or `deployed` wait carries on read-only — `Trak.landed` (`src/workflow/domain/trak.ts:771`) — so its composer can find a fix it is forbidden to plan. Before `conditions:` landed in #66 and #70, that trak could not exist.

    The shape is `handUp`'s mirror, on the same answer. `handUp` is child-only, refused at decode on a trak with no parent (`composer-output.ts:115`); `handOff` is the reverse, refused on a child beside the spawn ceiling at `:119`. In the template it is `{{^hasParent}}` against `handUp`'s `{{#hasParent}}` — `hasParent` is `parentView` in `src/workflow/domain/prompt.ts:95`, and it already guards exactly one section today. A child composer is never told hand-offs exist.

    Two decisions reverse `notes/2026-08/branching-into-new-traks.md`, which the build updates in the same change. The note says both paths stop for a person **on every mode** and lists *inheriting the mode with no gate* as rejected, reasoning that one press could start an unbounded chain nobody reads. Here `auto` accepts a hand-off unattended, `smart` and `manual` stop, the handed-off trak inherits the mode, and nothing bounds a chain. I raised the chain; it was reaffirmed.

    | What | Where | Note |
    |---|---|---|
    | `handOff` on `Finished` | `outputs/finished.ts` | A description. Optional, exact — a finish without one carries no key, as `handUp` does. Many per answer. |
    | Refuse on a child | `ComposerOutputFor` (`composer-output.ts:113`) | Beside the `handUp` and spawn-ceiling rules. Re-prompted with the reason. |
    | Hide it from a child | `prompts/templates/composer.md` | `{{^hasParent}}`, mirroring the `{{#hasParent}}` block at line 48. |
    | A gate on the finishing answer | `decide.ts:1297` | The `// **No gate, on every mode.**` comment at `:1304` is the thing being changed. `smart` and `manual` stop; `auto` does not. Presses: Approve, Send it back. |
    | Resolve the default branch | `src/vcs/` | New — nothing reads `origin/HEAD` today; `hostBranch` reads what the person stands on. No answer means refuse, with the reason. |
    | Create and start on approval | the route carrying the approval | `Trak.base` (`trak.ts:801`) set to the resolved branch, not `undefined`. Mint ids into an event first, as `SpawnChildren` does, so a restart hands back the same traks. |
    | The dirty refusal | `vcs.dirty()` with no argument | Asks the **host** repository. The whole approval is refused, with every path. |
    | `Failed`, retryable, on `auto` | | A refusal with nobody to read it fails the trak. Which `Failed` kind is a build call — a dirty host tree is none of `agent`, `provider`, `worktree`, `engine`. |
    | The link, both directions | `Trak` | Each names the other. Recorded and drawn; never routed on. |
    | The card | client | *Hand off.* Carries the description, the base branch **by name**, and that it does not come back. It is the only guard against reading a hand-off as a spawn. |

    ## What was set aside

    Long by construction — four rounds of options, and every rejected one is a thing a later step could plausibly resurrect.

    | What | What killed it |
    |---|---|
    | A requirement kind meaning *this belongs on its own trak* | The note's stopgap, meant to gather evidence. The three refusal messages are that evidence. |
    | `handOff` on a plan as well as the finishing answer | The composer that needs it has nothing left it may legally plan, so finishing is the honest answer. |
    | Refusing a hand-off at decode unless the branch merged or waits on it | Checkable, but it refuses honest hand-offs. The card carries the distinction instead. |
    | The host repository's `HEAD` as the base, as New Trak uses | Silently cuts the trak from whatever branch the person happens to be standing on. |
    | A ceiling: a handed-off trak may not hand off again | Reaffirmed after I raised it. `auto` means `auto`. |
    | Parking at the gate when `auto` cannot create the trak | Every failure here is retryable; `Failed` is the engine's standing answer. |
    | A third press finishing the trak and dropping the hand-off | Dropping it costs a composer turn, which is what puts the disagreement in the record. |
    | Creating the trak stopped, for a person to press | One press does the whole thing. The dirty refusal applies to the approval. |
    | A hand-off carrying an agent name, or the artifact that called for it | It would plan work against a base it has never seen. |
    | `pitch` / `newTraks` as the field name | Project vocabulary has neither. `handOff` reads beside `handUp` without a gloss. |

    Produce the artifact named `4-ui-prototype`.
after:
  where: the step prompt for step 4, rendered at 291b2ffe
  text: |-
    # This step

    Build a study of the two screens a composer hand-off needs, together, so a person can look at them: the card that carries a hand-off — its description, the base branch it will be cut from by name, and that it never comes back — and the finishing gate that now stops on `smart` and `manual` with Approve and Send it back. The card is the only thing keeping a hand-off from reading as a spawn, so that distinction is what the study has to make visible.

    ## How this work was asked for

    It started as:

    Remind me: did we add the ability for the composer to pitch a new trak?

    And then these **requirements** were recorded, oldest first. Later ones win, and
    `assumed` means somebody read it into the work rather than confirmed it:

    - **stated** — a UI prototype round settling the hand-off card and the finishing gate's presses together, before the build — nobody has seen either
      *2-think-through*
    - **stated** — a hand-off is accepted unattended on `auto` and gates only on `smart` and `manual`; the handed-off trak inherits the mode, and nothing bounds a chain of hand-offs. This reverses `notes/2026-08/branching-into-new-traks.md`, which says every mode stops and lists the unbounded chain as its reason — the build updates that note in the same change.
      *2-think-through*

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


    Read `.claude/skills/atelier/SKILL.md` first. The harness handles display,
    controls and saving; **spend your effort on the design.**

    **Nothing you write here is the implementation.** The study is throwaway, it lives
    under `.atelier/`, and no later step will build from your code — it will build
    from `What it settles`. Writing production-grade component code here is the
    failure mode: it costs the turn, and it tempts the step after you into inheriting
    a structure nobody reviewed.

    **A screen has to work on a phone, so a direction that only holds at desk width is
    half a direction.** The app installs to a home screen and 375px is the narrowest
    viewport in scope. Put the phone up beside the desk and say what moves between them —
    which controls survive, what the 44px touch floor does to a dense row, what the notch
    and the home indicator take. `client-style`'s phone section has the seam the
    implementation will be held to. Two exemptions: **a screen whose only host is the desktop
    shell's own window** — nothing serves it to a phone, so a narrow window is the survival
    width to judge it at instead — and **a second view of a screen that already has a phone
    layout**, which may be desk only, as the trak list's hex map is. The second is a view and
    never a screen: say which one still answers everything on a phone, because if none does
    you have designed a desk-only screen and called it a view.

    **You are settling what it should be, not whether it can be built.** A technical
    uncertainty is somebody else's step. If the design turns on one — this layout only
    works if the API can return X — that is `Still open`, not something to go and
    prove.

    **You are not the one choosing.** Put the directions up, make each one argue
    something different, and say what was picked. A study that presents one direction
    and a recommendation asked the person to ratify, not to decide, and that is the
    expensive kind of agreement.

    Read before you ask: the tokens are in a config, the component you are replacing
    already has its states, the existing studies under `.atelier/` may have settled
    half of it. Then ask about the gaps — a round that answers a question nobody asked
    costs a rebuild, a look, and the person's attention, and none of it is bought back
    by the designs being good.

    ## The plan

    - 0-generic — `.orkestra/.trak/0-generic.md`
    - 2-think-through — `.orkestra/.trak/2-think-through.md`
    - 4-ui-prototype  ← YOU ARE HERE
    - 5-scope-and-approach
    - 6-build
    - 7-review
    - 8-write-docs
    - 9-pull-request

    ## The step before yours: 2-think-through

    Here in full, so you do not have to open it. Everything earlier is a path above.

    ## Where this got to

    **Build it.** `handOff` — one optional field on the composer's *the work is already done* answer, carrying a description and nothing else, cut from the repository's default branch, never coming back.

    The forcing case is reachable now, and the engine already asks for this feature in its own words. Three refusal messages tell the composer to leave work to a new trak and give it no way to say so: `landedRefusal` (`src/workflow/domain/outputs/composer-output.ts:144`), the two arms of `walk` (`:203`, `:204`), and `assemble.ts:263`. A trak whose branch merged through a `merged` or `deployed` wait carries on read-only — `Trak.landed` (`src/workflow/domain/trak.ts:771`) — so its composer can find a fix it is forbidden to plan. Before `conditions:` landed in #66 and #70, that trak could not exist.

    The shape is `handUp`'s mirror, on the same answer. `handUp` is child-only, refused at decode on a trak with no parent (`composer-output.ts:115`); `handOff` is the reverse, refused on a child beside the spawn ceiling at `:119`. In the template it is `{{^hasParent}}` against `handUp`'s `{{#hasParent}}` — `hasParent` is `parentView` in `src/workflow/domain/prompt.ts:95`, and it already guards exactly one section today. A child composer is never told hand-offs exist.

    Two decisions reverse `notes/2026-08/branching-into-new-traks.md`, which the build updates in the same change. The note says both paths stop for a person **on every mode** and lists *inheriting the mode with no gate* as rejected, reasoning that one press could start an unbounded chain nobody reads. Here `auto` accepts a hand-off unattended, `smart` and `manual` stop, the handed-off trak inherits the mode, and nothing bounds a chain. I raised the chain; it was reaffirmed.

    | What | Where | Note |
    |---|---|---|
    | `handOff` on `Finished` | `outputs/finished.ts` | A description. Optional, exact — a finish without one carries no key, as `handUp` does. Many per answer. |
    | Refuse on a child | `ComposerOutputFor` (`composer-output.ts:113`) | Beside the `handUp` and spawn-ceiling rules. Re-prompted with the reason. |
    | Hide it from a child | `prompts/templates/composer.md` | `{{^hasParent}}`, mirroring the `{{#hasParent}}` block at line 48. |
    | A gate on the finishing answer | `decide.ts:1297` | The `// **No gate, on every mode.**` comment at `:1304` is the thing being changed. `smart` and `manual` stop; `auto` does not. Presses: Approve, Send it back. |
    | Resolve the default branch | `src/vcs/` | New — nothing reads `origin/HEAD` today; `hostBranch` reads what the person stands on. No answer means refuse, with the reason. |
    | Create and start on approval | the route carrying the approval | `Trak.base` (`trak.ts:801`) set to the resolved branch, not `undefined`. Mint ids into an event first, as `SpawnChildren` does, so a restart hands back the same traks. |
    | The dirty refusal | `vcs.dirty()` with no argument | Asks the **host** repository. The whole approval is refused, with every path. |
    | `Failed`, retryable, on `auto` | | A refusal with nobody to read it fails the trak. Which `Failed` kind is a build call — a dirty host tree is none of `agent`, `provider`, `worktree`, `engine`. |
    | The link, both directions | `Trak` | Each names the other. Recorded and drawn; never routed on. |
    | The card | client | *Hand off.* Carries the description, the base branch **by name**, and that it does not come back. It is the only guard against reading a hand-off as a spawn. |

    ## What was set aside

    Long by construction — four rounds of options, and every rejected one is a thing a later step could plausibly resurrect.

    | What | What killed it |
    |---|---|
    | A requirement kind meaning *this belongs on its own trak* | The note's stopgap, meant to gather evidence. The three refusal messages are that evidence. |
    | `handOff` on a plan as well as the finishing answer | The composer that needs it has nothing left it may legally plan, so finishing is the honest answer. |
    | Refusing a hand-off at decode unless the branch merged or waits on it | Checkable, but it refuses honest hand-offs. The card carries the distinction instead. |
    | The host repository's `HEAD` as the base, as New Trak uses | Silently cuts the trak from whatever branch the person happens to be standing on. |
    | A ceiling: a handed-off trak may not hand off again | Reaffirmed after I raised it. `auto` means `auto`. |
    | Parking at the gate when `auto` cannot create the trak | Every failure here is retryable; `Failed` is the engine's standing answer. |
    | A third press finishing the trak and dropping the hand-off | Dropping it costs a composer turn, which is what puts the disagreement in the record. |
    | Creating the trak stopped, for a person to press | One press does the whole thing. The dirty refusal applies to the approval. |
    | A hand-off carrying an agent name, or the artifact that called for it | It would plan work against a base it has never seen. |
    | `pitch` / `newTraks` as the field name | Project vocabulary has neither. `handOff` reads beside `handUp` without a gloss. |

    Produce the artifact named `4-ui-prototype`.
```

```yaml excerpt
src: captured
where: log.jsonl line 30 · what step 4 said, with the prompt as it was
text: |-
  No — not built. It is decided, and this trak is the one building it.

  - `handOff` appears nowhere in `src/`, `shared/` or `client/`. […]
  - `2-think-through` settled the shape: one optional `handOff` field […]

  The build is step 6. I am at step 4, the UI prototype for the hand-off card
  and the finishing gate, and have filed nothing yet.
```

```yaml excerpt
src: captured
where: log.jsonl line 31 · what the person typed
text: right, let's design it
```
