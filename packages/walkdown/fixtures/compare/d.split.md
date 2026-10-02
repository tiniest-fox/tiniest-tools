---
kind: tradeoff
title: Hiding is a rule; the issue and the uncitable flag are code that reads the same flag
line: Each part sits where its machinery already exists.
---

A rule may only write a fixed list of document fields, and can be undone through `otherwise`.

```yaml compare
heading: where each part of the feature lives
options:
  - name: All in FeedRules
    fails: Can raise the issue
    because: A rule is pure. It writes only fields on the engine’s allowlist and never raises a `SourceProblem`.
  - name: Rule hides, code flags
    chosen: true
  - name: All hardcoded
    fails: Hiding is claimed and undoable
    because: No claim, no `otherwise`, and a deploy for every change.
  - name: A rule per podcast source
    fails: Covers a new podcast source
    because: Every new podcast source needs its own copy.
aspects:
  - name: Can raise the issue
    cells:
      - { verdict: "no", mark: "no", explanation: "a rule never raises a `SourceProblem`" }
      - { verdict: "yes", mark: "yes", explanation: "`Fetcher` and `Refresh` raise it" }
      - { verdict: "yes", mark: "yes", explanation: "the branch can do anything" }
      - { verdict: "no", mark: "no", explanation: "a rule never raises a `SourceProblem`" }
  - name: Hiding is claimed and undoable
    cells:
      - { verdict: "yes", mark: "yes", explanation: "the same claim and `otherwise`" }
      - { verdict: "yes", mark: "yes", explanation: "rule 78 claims `visible`; `otherwise` undoes it" }
      - { verdict: "no", mark: "no", explanation: "no claim recorded, no `otherwise`" }
      - { verdict: "yes", mark: "yes", explanation: "each copy claims its own source" }
  - name: Covers a new podcast source
    cells:
      - { verdict: "yes", mark: "yes" }
      - { verdict: "yes", mark: "yes", explanation: "global, by `source_type`" }
      - { verdict: "yes", mark: "yes" }
      - { verdict: "no", mark: "no", explanation: "only once someone copies the rule to it" }
shared:
  - name: Display URL
    explanation: "`Item#public_url` needs code either way"
cost: Two places read `link_missing` and have to agree.
```
