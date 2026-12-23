---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-21-product-skill-bindings

English | [中文](2026-12-21-product-skill-bindings.zh.md)

## Summary

Adds durable Session product-skill bindings and a product-skills message source used for selected skill context and revocation notices.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-21-product-skill-bindings
baseline: false
changes:
  - root: "event:agent/inbox/spliced"
    previous: "2026-12-03-knowledge-base-integration"
    after: "dd1105a8e4ddc88f98930390c9fe4fbf007602bc39a583b39504a3673b551dfe"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-12-03-knowledge-base-integration"
    after: "a994ce24beb78c01c8ae137a376a7b7fc6b698350ce74850312180697034f948"
    decision: same-version
  - root: "event:knowledge-base/binding-set"
    previous: "2026-12-03-knowledge-base-integration"
    after: "b2a1aaf719573832dcde3dc853ae588e081c90a074aa2b2adb5f2a1767b79c66"
    decision: same-version
  - root: "event:product-skills/binding-set"
    previous: null
    after: "55d81a9d21f0f7f83a564a2aa174f573e49118a6e58766543fd352360b75680d"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-12-03-knowledge-base-integration"
    after: "35e858a6a2774729a6b89cfc0fe39af8492a2aa39aebe9113b55cc072112fc52"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-12-03-knowledge-base-integration"
    after: "941ece8dcba77fa8fe18ff9b0af99f6e1ee56599041ec26fc76b7291820ff3de"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Existing logs remain readable because the new event and message source appear only in new writes. Current readers validate and project the binding, materialize only currently enabled versions, and append a notice when a selection is revoked. Older readers refuse the unknown event or message source before resuming the Session, so they cannot silently drop active skill instructions; downgrade of such a Session is not supported.

The unified-catalog flow no longer writes or executes these Session bindings. Their events and rendered messages remain historical for replay; skills are selected per message and loaded through the Harness skill registry.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/context/knowledge-base/tests packages/client/ui-knowledge-base/tests: 44 tests passed. pnpm run build:check: host and client aggregate checks passed.

<a id="dev-note"></a>
## Dev Note

None.
