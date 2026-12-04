---
description: "Knowledge-base selection dialog, composer binding strip, and embedded management workspace for the DeepSeek Harness Web GUI."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-knowledge-base

English | [中文](README.zh.md)

## Summary

This Client plugin adds Knowledge to the composer's Add menu, manages a Session-scoped multi-select binding, and hosts the independent knowledge management application in a main panel. It uses the shared Harness modal, controls, theme tokens, and responsive behavior.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further exploration](#further-exploration)
- [Model experience](#model-experience)
- [Known limitations and deferred work](#known-limitations-and-deferred-work)

-----

## Use this package

Mount the package beside `ui-commands` and `ui-conversation`. Selecting Knowledge from the composer opens a two-column picker; saved selections appear in a compact strip above the composer. The sidebar Knowledge panel embeds the configured management URL.

### Interaction states

The picker distinguishes loading, empty access, no search matches, save failure, selection limit, and saving. Folders show their parent path and indent their children; only Spaces have checkboxes. Closing or failing the save keeps the draft open, and a failed strip action keeps the current binding visible with its localized error. Ctrl, Cmd, and Shift key handling belongs to the native checkbox and modal controls.

## Understand the implementation

One `KnowledgeDialogController` owns each Session's draft and save lifecycle. The current committed binding is read from `knowledgeBaseBinding`; the draft is never committed as a client-only global setting.

The management panel reads `knowledgeBase.info()` for its runtime URL and credential-configured state. It never receives the API key.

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

- The management page is embedded with an iframe and therefore retains the knowledge platform's own navigation, authentication, and lifecycle. Browsers can hide DNS, TLS, mixed-content, CSP, and frame-policy failures, so the panel's error event and 12-second load deadline provide best-effort detection; the external-window action remains available.

### Dev Note

None.
