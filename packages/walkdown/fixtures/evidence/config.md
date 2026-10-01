---
title: The thresholds moved from code to the organization's config
line: The same two numbers, now read per organization, with the old values as the default.
---

```yaml before-after
lang: yaml
before:
  where: config/judge.yml · 7a10c3e
  text: |
    cached_answer:
      threshold: 0.45
after:
  where: config/judge.yml · e94b2d1
  text: |
    cached_answer:
      threshold: 0.45
      mismatch: 0.50
      per_organization: true
```
