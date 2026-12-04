---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-03-knowledge-base-integration

[English](2026-12-03-knowledge-base-integration.md) | 中文

## 概述

新增只写知识库绑定会话事件，以及新 Web 插件使用的 knowledge-base 上下文来源。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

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
## 兼容性

已有记录仍然有效，旧读取器会连同 JSON 元数据保留新的生产者来源类型。新读取器接纳只写绑定事件，并可在不加载知识库插件的情况下回放绑定投影和模型可见的用户角色上下文。该来源不授予权限，访问控制仍由在线知识库 API 执行。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/context/knowledge-base/tests packages/client/ui-knowledge-base/tests packages/client/ui-commands/tests/service.client.spec.ts：98 个测试通过；专用 Chromium 知识库 E2E 与真实 HTTP 初始化 E2E 也通过。

<a id="dev-note"></a>
## 开发备注

无。
