---
description: "Single-column knowledge-base selection dialog, Session-panel count, and embedded management workspace for the DeepSeek Harness Web GUI."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-knowledge-base

English | [中文](README.zh.md)

## Summary

This Client plugin adds Knowledge to the composer's Add menu, manages a Session-scoped multi-select binding, reports its count in the Session panel, and hosts the independent knowledge management application in the default main panel. Its single-column picker uses the shared Harness modal, controls, theme tokens, and responsive behavior.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further exploration](#further-exploration)
- [Model experience](#model-experience)
- [Known limitations and deferred work](#known-limitations-and-deferred-work)

-----

## Use this package

Mount the package beside `ui-commands`, `ui-conversation`, and `ui-session-panel`. Selecting Knowledge from the composer or the Session panel's Knowledge row opens a single-column picker. When credentials are configured, Harness initially opens the embedded management workspace; its Session panel reports the current count below Environment.

### Interaction states

The picker distinguishes loading, empty access, no search matches, save failure, selection limit, and saving. Folders show their parent path and indent their children; only Spaces have checkboxes. Checking a Space selects it, and unchecking it removes it from the draft. Save failures and selection-limit feedback appear below the selection controls. Closing or failing the save keeps the draft open. Ctrl, Cmd, and Shift key handling belongs to the native checkbox and modal controls.

## Understand the implementation

One `KnowledgeDialogController` owns each Session's draft and save lifecycle. The current committed binding is read from `knowledgeBaseBinding`; the draft is never committed as a client-only global setting.

The management panel requests a fresh short-lived, single-use browser launch URL whenever it mounts or retries. It never receives the API key. Loading ends only after the iframe load event and a versioned ready message; Harness then shares the active light/dark mode, semantic colors, font family, font size, and line height. The embedded knowledge application removes its own navigation when iframe-hosted, while a standalone page keeps the complete management UI.

## Further exploration

- [Host knowledge package](../../context/knowledge-base/README.md) — selection projection and retrieval.
- [Commands](../../client/ui-commands/README.md) — composer menu registration.
- [Sidebar](../../client/ui-sidebar/README.md) — global panel registration.

## Model Experience

### Session knowledge binding

#### What the model sees

This Client package submits no prompt content. It changes only the durable `knowledgeBaseBinding` that the Host reads before the next human step.

#### Token effect

The binding itself adds no model tokens.

#### KV Cache effect

No direct effect until the Host appends retrieved evidence.

## Known Limitations and Deferred Work

- The management page is embedded with an iframe and therefore retains the knowledge platform's authentication and lifecycle. Parent-origin validation protects theme and team-switch messages. The business ready message provides definitive startup confirmation; browsers can still hide DNS, TLS, mixed-content, CSP, and frame-policy failures, so a 12-second deadline remains as a timeout fallback. Backend dependency failures are reported separately from account and transport failures.

### Dev Note

None.
