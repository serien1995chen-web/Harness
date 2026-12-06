# Knowledge Base

English | [中文](knowledge-base.zh.md)

## Summary

`ctx.knowledgeBase` is the Host-side integration between a Session and the external knowledge platform. It exposes accessible Space listing, Session binding, and deployment display facts through Typert Remote. It never imports knowledge-domain storage packages.

## Binding

`knowledge-base/binding-set` is a log-only Session event. The `knowledgeBaseBinding` projection contains the selected Space ids, an opaque revision, and the update timestamp, or null when unbound. New Sessions start null; forks inherit the parent prefix.

## Retrieval

The service observes `agent/pre-step`, delegates first, and retrieves only when the accepted messages include a human `user` source and the Session binding is non-empty. The returned evidence is appended as a source-attributed user-role snapshot and therefore remains replayable.

## Client

[`ui-knowledge-base`](../../packages/client/ui-knowledge-base/README.md) provides the Add-menu entry, selection dialog, composer strip, and embedded management workspace.

## Failures

HTTP, authentication, unavailable-Space, and no-evidence failures terminate the current turn. Partial evidence continues with an explicit degraded notice.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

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
