---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-21-product-skill-bindings

[English](2026-12-21-product-skill-bindings.md) | 中文

## 概述

增加持久化的会话产品技能绑定，以及用于已选技能上下文和失效通知的 product-skills 消息来源。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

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
## 兼容性

已有日志仍可读取，因为新事件和消息来源只会出现在新写入中。当前读取器会校验并投影绑定，只物化当前仍开启的版本，并在选择失效时追加通知。旧读取器会在恢复会话前拒绝未知事件或消息来源，因此不会静默丢弃仍有效的技能指令；不支持将这类会话降级给旧版本读取。

统一目录流程不再写入或执行这些会话绑定。其事件和已渲染消息会作为历史保留以便重放；skill 改为按消息选择，并通过 Harness skill 注册表加载。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/context/knowledge-base/tests packages/client/ui-knowledge-base/tests：44 个测试通过。pnpm run build:check：Host 与 Client 聚合检查均通过。

<a id="dev-note"></a>
## 开发备注

无。
