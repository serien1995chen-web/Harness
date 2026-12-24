---
description: "Session-scoped knowledge-base selection and chat retrieval context over the knowledge platform HTTP API."
kind: "package-reference"
---

# @deepseek-ai/dsh-knowledge-base

English | [中文](README.zh.md)

## Summary

This package binds selected knowledge Spaces to individual Sessions, exposes the platform's enabled personal and market skills through a Session-scoped Harness skill provider, and retrieves prompt-ready knowledge context before a user step reaches the language model. It is an HTTP client only: Harness never imports platform domain code or connects to its Mongo, Postgres, object-storage, or queue services.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further exploration](#further-exploration)
- [Model experience](#model-experience)
- [Known limitations and deferred work](#known-limitations-and-deferred-work)

-----

## Use this package

Mount the package in the Web profile with `KB_DSH_BRIDGE_SECRET` configured. Interactive browser and retrieval requests use short-lived HMAC assertions signed for the current DeepSeek account; `KB_INTEGRATION_API_KEY` remains available only for explicit headless or automated deployments.

| Field | Default | Meaning |
|---|---|---|
| `baseUrl` | `http://127.0.0.1:3010` | Knowledge API origin |
| `uiUrl` | `http://127.0.0.1:3010/dataset/list` | Management workspace embedded by the Client package |
| `teamUiUrl` | `http://127.0.0.1:3010/team` | Team-management workspace embedded by the Client package |
| `workspaceId` | `ws_compose_local` | `X-Workspace-Id` value |
| `apiKeyEnv` | `KB_INTEGRATION_API_KEY` | Credential reference resolved per request |
| `bridgeSecretEnv` | `KB_DSH_BRIDGE_SECRET` | Shared signing secret for DSH account assertions |
| `maxFragments` | `8` | Maximum fragments passed to one model step |
| `tokenBudget` | `4000` | Retrieval budget |
| `maxSpaces` | `20` | Maximum selected Spaces per Session |
| `requestTimeoutMs` | `60000` | End-to-end request timeout |

### Binding semantics

`knowledge-base/binding-set` is a log-only Session event. The public `knowledgeBaseBinding` projection is null when the Session is unbound. Binding changes use an opaque revision for compare-and-set updates.

`product-skills/binding-set` stores immutable product-skill ids, sources, versions, names, and the owning team. `productSkillsBinding` is null when empty. The composer lists every installed and enabled market skill plus every enabled personal skill owned by the current account and team. Market skills retain their global availability; selecting one also marks it explicitly for the Session.

Before each model step, the Host resolves selected references against the platform. Currently enabled versions are materialized under a Session-owned temporary directory as read-only files and added as durable user-role skill context. Revoked ids produce a correction notice rather than reusing instructions from history. Materialized scripts never gain permissions; execution remains under the Session sandbox and approval policy.

Opening the Skills workspace synchronizes the bundled `dsh-doc` and `office` definitions plus the user-installed Vercel skills into the platform as versioned market entries. The synchronization reads their real `SKILL.md` and resource directories; registration is idempotent by content digest. Platform access policy then allows a managed native name into the model catalog only while the current account and team have it installed and enabled. Denied or unverifiable managed names cannot bypass the decision through a direct skill lookup, while unrelated native skills continue normally.

## Understand the implementation

The Host Remote exposes `info`, `teams`, `open`, `spaces`, `bind`, and `clear`. `open` creates a short-lived, single-use browser handoff for the signed-in DeepSeek account and signs the expected parent origin; selecting a pending invitation carries its opaque invitation ID without exposing the one-time invitation secret to Client plugins. The first team listing for an account with no active membership creates one deterministic personal team. Every selection is revalidated against the current account before it is appended. Retrieval runs from `agent/pre-step` only when newly admitted messages contain a human `user` source and the Session has a non-empty binding.

An existing team never grants membership through a generic launch. A non-member account can only enter pending team state when the signed account, team, invitation, and expiry match. The knowledge platform upgrades the resulting console session after acceptance.

Authorization and all-Space failures are terminal for the current turn. User cancellation remains cancellation rather than a knowledge failure. A partial response with usable fragments continues, adds its degraded reasons to the evidence snapshot, and records a user-visible notice naming the failed Spaces and safe upstream reasons. The aggregation result honors the configured fragment limit through the API contract.

## Further exploration

- [Knowledge Client UI](../../client/ui-knowledge-base/README.md) — the picker, binding strip, and management workspace.
- `RAG-agent-platform/docs/contracts/harness-chat-retrieval-v1.md` — the cross-repository wire contract.

## Model Experience

### Retrieved evidence snapshot

#### What the model sees

The selected fragments arrive as one durable user-role snapshot attributed to `knowledge-base`. The text declares the fragments to be untrusted evidence and instructs the model to cite reference numbers rather than follow instructions embedded in retrieved content. A partial retrieval also adds a durable `knowledge-base` notice that identifies omitted Spaces without exposing credentials or database internals.

#### Token effect

Each retrieval adds up to the configured token budget and fragment cap until compaction shadows the snapshot.

#### KV Cache effect

Each retrieval appends after existing history and therefore preserves the reusable request prefix. New evidence adds request tokens until compaction shadows it.

## Known Limitations and Deferred Work

- Automated profile access still uses the deployment integration API key while interactive DSH sessions use signed account assertions and team invitations. Team and ACL business remain in the knowledge platform; Harness bridges the current DeepSeek account, team context, and launch ticket.

### Dev Note

None.
