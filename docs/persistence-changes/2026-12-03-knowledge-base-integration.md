---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-03-knowledge-base-integration

English | [中文](2026-12-03-knowledge-base-integration.zh.md)

## Summary

Adds the log-only knowledge-base binding event and the knowledge-base context source used by the new Web plugin.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-knowledge-base-integration
baseline: false
changes:
  - root: "event:agent/inbox/spliced"
    previous: "2026-11-24-todo-reminder-source"
    after: "c8115150ba7f51db720b5fb1e743a528500621c18b144ecb31e4f62282bdac95"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-11-24-todo-reminder-source"
    after: "c96a6a296589f9497068d781f81ab8c5497394dd80fe5a753e2c7e1724c15198"
    decision: same-version
  - root: "event:knowledge-base/binding-set"
    previous: null
    after: "900ad63ada5c589568ee6c8aaa99bc58b027c67c4bdc5c19e539fad48bead357"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-11-24-todo-reminder-source"
    after: "af50659806b2164cfcc2228c7bc38450e36520ee3c11258766cc8d8d6bc078fc"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-11-24-todo-reminder-source"
    after: "95fb6b2365a06bc7591d70d173a8675da248be2e56821d8b2f6741bd7c4c24c5"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Existing records remain valid and old readers preserve the new producer-owned source kinds with their JSON metadata. New readers admit the log-only binding event and replay both binding projections and model-visible user-role context without loading the knowledge-base plugin. The source grants no authority, and access remains enforced by the live knowledge API.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/context/knowledge-base/tests packages/client/ui-knowledge-base/tests packages/client/ui-commands/tests/service.client.spec.ts: 98 tests passed; the dedicated Chromium knowledge-base E2E and real HTTP bootstrap E2E also passed.

<a id="dev-note"></a>
## Dev Note

None.
