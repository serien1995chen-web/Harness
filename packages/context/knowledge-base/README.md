---
description: "Session-scoped knowledge-base selection and chat retrieval context over the knowledge platform HTTP API."
kind: "package-reference"
---

# @deepseek-ai/dsh-knowledge-base

English | [中文](README.zh.md)

## Summary

This package binds selected knowledge Spaces to individual Sessions and retrieves prompt-ready fragments before a user step reaches the language model. It is an HTTP client only: Harness never imports knowledge-base domain code or connects to its Mongo, Postgres, object-storage, or queue services.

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
