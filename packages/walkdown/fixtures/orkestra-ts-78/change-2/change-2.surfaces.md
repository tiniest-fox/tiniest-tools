---
title: Three prompts and trak.md change; the UI, the API, config and MCP do not
line: Every surface the change could reach, including the ones it leaves empty, with the element that makes each one.
---

```yaml table
columns:
  - surface
  - where
  - what this change puts there
  - made by
rows:
  - - Prompt
    - step prompt
    - the opening message follows under `## How this work was asked for`, with the requirements in the same section
    - "`intent.heading`"
  - - Prompt
    - composer prompt
    - its own `## Request` is gone; the message is under the same heading as a step's
    - "`names.composer`"
  - - Prompt
    - system prompt
    - 'one sentence: `trak.md` "names the work and says how it was asked for"'
    - "`names.system`"
  - - On disk
    - .orkestra/.trak/trak.md
    - "`## The request` is renamed `## How this work was asked for`"
    - "`names.trak`"
  - - UI
    - ""
    - Nothing. The client already draws the plan title as the headline and the message unlabelled beneath it.
    - ""
  - - API
    - ""
    - Nothing.
    - ""
  - - Config
    - ""
    - Nothing.
    - ""
  - - MCP
    - ""
    - Nothing. Orkestra exposes no MCP server.
    - ""
```

```yaml shift
before: >-
  The message sat under `# The request` in a step, `## Request` in the
  composer and `## The request` in trak.md. The requirements had a heading of
  their own.
after: >-
  All three say `## How this work was asked for`. In a prompt, "It
  started as:" dates the message and the requirements follow in the same section.
```
