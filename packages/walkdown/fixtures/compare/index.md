---
# INVENTED. Not the walkdown of a real change. Written to exercise the compare figure: two
# peers here, a decision against three set aside in d.split, three peers in peers.three and
# a decision against one in d.one. None of it describes real code.
#
# A snapshot: `head` is the fixture repository's first commit (`scripts/fixture-repo.ts`
# builds it from `fixtures/repo/`) only so that `check --repo` and `build --repo` resolve it.
walkdown: 1
slug: compare
head: b42d74b1c550d491c6ea73646fb60aa13b3d369f
motivation: A podcast episode with no `<link>` was cited with a URL nobody could open, and the rule that hid them belonged to one source.
title: A rule can now belong to every source of a type instead of one source
line: A rule's logic, its steps, and its claims and withdrawal work the same for both kinds; what differs is who it belongs to, where it reaches, when it runs and who may change it.
claims:
  - d.split
  - d.one
  - peers.three
---

```yaml compare
heading: source rule · global rule
options:
  - name: Source rule
  - name: Global rule
aspects:
  - name: Belongs to
    cells:
      - { verdict: one source, explanation: "one `source_id` and that source’s organization" }
      - { verdict: a source type, explanation: "a `source_type`; no source, no organization" }
  - name: Runs
    cells:
      - { verdict: second, explanation: "after the global rules, by `position`" }
      - { verdict: first, explanation: "before every source rule, by `position`" }
  - name: Managed from
    cells:
      - { verdict: console + MCP, mark: yes, explanation: "the admin console and the MCP tools" }
      - { verdict: MCP only, mark: mixed, explanation: "[the MCP tools only](#d.split)" }
  - name: Claim kept when a metadata key is missing
    cells:
      - { verdict: "no", mark: "no", explanation: "the claim may lapse, as it always could" }
      - { verdict: "yes", mark: "yes", explanation: "while the key could still change the outcome" }
shared:
  - name: Logic
    explanation: conditions and `otherwise`, evaluated the same way
  - name: Claims
    explanation: recorded in `rule_claims` with the rule’s id
```
