# 知识库

[English](knowledge-base.md) | 中文

## 概述

`ctx.knowledgeBase` 是会话与外部知识库平台之间的 Host 集成。它通过 Typert Remote 提供可访问空间列表、会话绑定和部署展示信息，并且不导入知识库领域存储包。

## 绑定

`knowledge-base/binding-set` 是只写会话日志的事件。`knowledgeBaseBinding` 投影包含所选空间 ID、不透明 revision 和更新时间；未绑定时为 null。新会话默认为 null，fork 通过父会话前缀继承绑定。

## 检索

服务监听 `agent/pre-step`，先委托后续处理；只有被接纳的消息包含人类 `user` 来源且当前会话存在绑定时才执行检索。返回证据作为带来源的 user-role 快照追加，因此能够重放。

## 客户端

[`ui-knowledge-base`](../../packages/client/ui-knowledge-base/README.zh.md) 提供加号菜单入口、选择弹窗、输入框绑定条和嵌入式管理工作台。

## 失败

HTTP、鉴权、空间不可用和无证据错误会终止当前轮次；有部分有效证据时继续，并附带明确的降级说明。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxknowledgebase--knowledgebaseservice"></a>

### `ctx.knowledgeBase` — `KnowledgeBaseService`

Host owner of knowledge selection, management configuration, and RAG retrieval.

```ts cordis-catalog
/**
 * Return deployment-safe knowledge UI settings.
 * @returns management URL, selection cap, and credential presence.
 */
@Remote('info') async info(): Promise<KnowledgeInfoValue>

/**
 * List accessible knowledge nodes through the Host API Key.
 * @param request - live Session whose browser is asking.
 * @param signal - caller cancellation.
 * @returns accessible spaces and folders.
 */
@Remote('spaces') async spaces(request: KnowledgeSpacesRequest, signal: AbortSignal): Promise<KnowledgeSpacesValue>

/**
 * Replace one Session's selected knowledge Spaces.
 * @param request - selection and exact observed revision.
 * @returns the committed binding.
 */
@Remote('bind') bind(request: KnowledgeBindRequest): Promise<KnowledgeBaseBinding>

/**
 * Clear one Session's knowledge binding.
 * @param request - Session and exact observed revision.
 * @returns after the tombstone binding is durable.
 */
@Remote('clear') clear(request: KnowledgeClearRequest): Promise<void>
```

Types: [KnowledgeBaseBinding](knowledge-base session projection is owned by packages/context/knowledge-base/README.md) · [KnowledgeBindRequest](knowledge selection request is owned by packages/context/knowledge-base/README.md) · [KnowledgeClearRequest](knowledge clear request is owned by packages/context/knowledge-base/README.md) · [KnowledgeInfoValue](knowledge deployment summary is owned by packages/context/knowledge-base/README.md) · [KnowledgeSpacesRequest](knowledge Space listing request is owned by packages/context/knowledge-base/README.md) · [KnowledgeSpacesValue](knowledge Space listing response is owned by packages/context/knowledge-base/README.md)

Source: [`packages/context/knowledge-base/src/service.ts`](../../packages/context/knowledge-base/src/service.ts)
<!-- END GENERATED cordis-surface -->
